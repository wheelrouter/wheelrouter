import { WheelRouterError } from "./error.js";
import {
  validateManagedKeyCreateRequest,
  validateManagedKeyUpdateRequest,
} from "./managed-key-request-validation.js";
import { parseServerSentEvents } from "./sse.js";
import {
  isActivityListResponse,
  isChatCompletionEvent,
  isChatCompletionResponse,
  isCreditsResponse,
  isCurrentKeyResponse,
  isEmbeddingResponse,
  isGenerationResponse,
  isManagedKeyListResponse,
  isManagedKeyCreateResponse,
  isManagedKeyResponse,
  isManagedKeyRevokeResponse,
  isModelCountResponse,
  isModelEndpointsResponse,
  isModelListResponse,
  isProviderListResponse,
  isResponseCacheAnalyticsResponse,
  isResponseEvent,
  isResponseObject,
  isTextCompletionEvent,
  isTextCompletionResponse,
  isZdrEndpointListResponse,
} from "./validation.js";
import type {
  ActivityListRequest,
  ActivityListResponse,
  ChatCompletionEvent,
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionStreamRequest,
  CreditsResponse,
  CurrentKeyResponse,
  EmbeddingRequest,
  EmbeddingResponse,
  GenerationResponse,
  ManagedKeyListRequest,
  ManagedKeyListResponse,
  ManagedKeyCreateRequest,
  ManagedKeyCreateResponse,
  ManagedKeyResponse,
  ManagedKeyRevokeResponse,
  ManagedKeyUpdateRequest,
  ModelListResponse,
  ModelCountRequest,
  ModelCountResponse,
  ModelEndpointsRequest,
  ModelEndpointsResponse,
  ProviderListResponse,
  ResponseCacheAnalyticsResponse,
  RequestOptions,
  ResponseEvent,
  ResponseObject,
  ResponseRequest,
  ResponseStreamRequest,
  TextCompletionEvent,
  TextCompletionRequest,
  TextCompletionResponse,
  TextCompletionStreamRequest,
  WheelRouterOptions,
  ZdrEndpointListResponse,
} from "./types.js";

const DEFAULT_BASE_URL = "http://localhost:3000/v1";
const MAX_API_KEY_LENGTH = 4_096;
const MAX_REQUEST_ID_LENGTH = 256;
const MAX_GENERATION_ID_LENGTH = 256;
const FORBIDDEN_DEFAULT_HEADERS = new Set(["authorization", "content-type"]);
const MODEL_COUNT_QUERY_KEYS = [
  "input_modalities",
  "output_modalities",
  "category",
  "provider",
  "max_input_price",
  "max_output_price",
  "min_context",
  "q",
  "search",
  "supported_parameters",
] as const;
const MODEL_ENDPOINT_QUERY_KEYS = [
  "provider",
  "status",
  "zdr",
  "byok",
  "shared_credits",
  "data_policy",
] as const;
const MANAGED_KEY_LIST_QUERY_KEYS = [
  "include_disabled",
  "status",
  "offset",
  "limit",
  "workspace_id",
] as const;

function validateApiKey(apiKey: string): void {
  if (
    apiKey.length === 0 ||
    apiKey !== apiKey.trim() ||
    apiKey.length > MAX_API_KEY_LENGTH ||
    /\p{Cc}/u.test(apiKey)
  ) {
    throw new TypeError("Invalid API key");
  }
}

function normalizeBaseURL(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("Invalid base URL");
  }

  const path = url.pathname.replace(/\/+$/u, "") || "/";
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== "" ||
    (path !== "/" && path !== "/v1")
  ) {
    throw new TypeError("Invalid base URL");
  }

  url.pathname = path === "/" ? "/v1" : path;
  return url.toString().replace(/\/$/u, "");
}

function validateDefaultHeaders(value: HeadersInit | undefined): Headers {
  const headers = new Headers(value);
  for (const name of headers.keys()) {
    if (FORBIDDEN_DEFAULT_HEADERS.has(name.toLowerCase())) {
      throw new TypeError(`Default header is reserved: ${name.toLowerCase()}`);
    }
  }
  return headers;
}

function safeRequestId(value: string | null): string | undefined {
  return value !== null &&
    value.length <= MAX_REQUEST_ID_LENGTH &&
    /^[a-zA-Z0-9._:-]+$/u.test(value)
    ? value
    : undefined;
}

function encodeModelPathSegment(value: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value !== value.trim() ||
    value.length > 256 ||
    /\p{Cc}/u.test(value)
  ) {
    throw new TypeError("Invalid model path");
  }
  try {
    return encodeURIComponent(value);
  } catch {
    throw new TypeError("Invalid model path");
  }
}

function encodeManagedKeyId(value: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value !== value.trim() ||
    value.length > 256 ||
    /\p{Cc}/u.test(value)
  ) {
    throw new TypeError("Invalid managed key id");
  }
  try {
    return encodeURIComponent(value);
  } catch {
    throw new TypeError("Invalid managed key id");
  }
}

async function toWheelRouterError(
  response: Response,
): Promise<WheelRouterError> {
  try {
    await response.body?.cancel();
  } catch {
    // Error details intentionally ignore the response body.
  }
  const requestId = safeRequestId(response.headers.get("x-request-id"));
  return new WheelRouterError(`Request failed with status ${response.status}`, {
    status: response.status,
    code: `http_${response.status}`,
    ...(requestId === undefined ? {} : { requestId }),
  });
}

async function parseJsonResponse<T>(
  response: Response,
  validate: (value: unknown) => value is T,
): Promise<T> {
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new WheelRouterError("Response body is not valid JSON", {
      status: response.status,
      code: "invalid_response_body",
    });
  }
  if (!validate(value)) {
    throw new WheelRouterError(
      "Response body does not match the expected schema",
      {
        status: response.status,
        code: "invalid_response_shape",
      },
    );
  }
  return value;
}

export class WheelRouter {
  readonly models: {
    list: (options?: RequestOptions) => Promise<ModelListResponse>;
    count: (
      query?: ModelCountRequest,
      options?: RequestOptions,
    ) => Promise<ModelCountResponse>;
    endpoints: {
      list: (
        author: string,
        slug: string,
        query?: ModelEndpointsRequest,
        options?: RequestOptions,
      ) => Promise<ModelEndpointsResponse>;
    };
  };

  readonly providers: {
    list: (options?: RequestOptions) => Promise<ProviderListResponse>;
  };

  readonly endpoints: {
    zdr: {
      list: (options?: RequestOptions) => Promise<ZdrEndpointListResponse>;
    };
  };

  readonly key: {
    get: (options?: RequestOptions) => Promise<CurrentKeyResponse>;
  };

  readonly keys: {
    list: (
      query?: ManagedKeyListRequest,
      options?: RequestOptions,
    ) => Promise<ManagedKeyListResponse>;
    get: (id: string, options?: RequestOptions) => Promise<ManagedKeyResponse>;
    create: (
      body: ManagedKeyCreateRequest,
      options?: RequestOptions,
    ) => Promise<ManagedKeyCreateResponse>;
    update: (
      id: string,
      body: ManagedKeyUpdateRequest,
      options?: RequestOptions,
    ) => Promise<ManagedKeyResponse>;
    revoke: (
      id: string,
      options?: RequestOptions,
    ) => Promise<ManagedKeyRevokeResponse>;
  };

  readonly credits: {
    get: (options?: RequestOptions) => Promise<CreditsResponse>;
  };

  readonly activity: {
    list: (
      query?: ActivityListRequest,
      options?: RequestOptions,
    ) => Promise<ActivityListResponse>;
  };

  readonly generations: {
    get: (id: string, options?: RequestOptions) => Promise<GenerationResponse>;
  };

  readonly cache: {
    analytics: {
      get: (
        options?: RequestOptions,
      ) => Promise<ResponseCacheAnalyticsResponse>;
    };
  };

  readonly chat: {
    completions: {
      create: {
        (
          body: ChatCompletionStreamRequest,
          options?: RequestOptions,
        ): Promise<AsyncIterable<ChatCompletionEvent>>;
        (
          body: ChatCompletionRequest,
          options?: RequestOptions,
        ): Promise<ChatCompletionResponse>;
      };
    };
  };

  readonly embeddings: {
    create: (
      body: EmbeddingRequest,
      options?: RequestOptions,
    ) => Promise<EmbeddingResponse>;
  };

  readonly completions: {
    create: {
      (
        body: TextCompletionStreamRequest,
        options?: RequestOptions,
      ): Promise<AsyncIterable<TextCompletionEvent>>;
      (
        body: TextCompletionRequest,
        options?: RequestOptions,
      ): Promise<TextCompletionResponse>;
    };
  };

  readonly responses: {
    create: {
      (
        body: ResponseStreamRequest,
        options?: RequestOptions,
      ): Promise<AsyncIterable<ResponseEvent>>;
      (
        body: ResponseRequest,
        options?: RequestOptions,
      ): Promise<ResponseObject>;
    };
  };

  readonly #apiKey: string;
  readonly #baseURL: string;
  readonly #fetch: typeof globalThis.fetch;
  readonly #defaultHeaders: Headers;

  constructor(options: WheelRouterOptions) {
    validateApiKey(options.apiKey);
    this.#apiKey = options.apiKey;
    this.#baseURL = normalizeBaseURL(options.baseURL ?? DEFAULT_BASE_URL);
    this.#fetch = options.fetch ?? globalThis.fetch;
    if (typeof this.#fetch !== "function")
      throw new TypeError("Fetch is not available");
    this.#defaultHeaders = validateDefaultHeaders(options.defaultHeaders);

    this.models = {
      list: (requestOptions) => this.#listModels(requestOptions),
      count: (query, requestOptions) =>
        this.#countModels(query, requestOptions),
      endpoints: {
        list: (author, slug, query, requestOptions) =>
          this.#listModelEndpoints(author, slug, query, requestOptions),
      },
    };
    this.providers = {
      list: (requestOptions) => this.#listProviders(requestOptions),
    };
    this.endpoints = {
      zdr: {
        list: (requestOptions) => this.#listZdrEndpoints(requestOptions),
      },
    };
    this.key = {
      get: (requestOptions) => this.#getCurrentKey(requestOptions),
    };
    this.keys = {
      list: (query, requestOptions) =>
        this.#listManagedKeys(query, requestOptions),
      get: (id, requestOptions) => this.#getManagedKey(id, requestOptions),
      create: (body, requestOptions) =>
        this.#createManagedKey(body, requestOptions),
      update: (id, body, requestOptions) =>
        this.#updateManagedKey(id, body, requestOptions),
      revoke: (id, requestOptions) =>
        this.#revokeManagedKey(id, requestOptions),
    };
    this.credits = {
      get: (requestOptions) => this.#getCredits(requestOptions),
    };
    this.activity = {
      list: (query, requestOptions) =>
        this.#listActivity(query, requestOptions),
    };
    this.generations = {
      get: (id, requestOptions) => this.#getGeneration(id, requestOptions),
    };
    this.cache = {
      analytics: {
        get: (requestOptions) =>
          this.#getResponseCacheAnalytics(requestOptions),
      },
    };
    this.chat = {
      completions: {
        create: this.#createChatCompletion.bind(this),
      },
    };
    this.embeddings = {
      create: (body, requestOptions) =>
        this.#createEmbedding(body, requestOptions),
    };
    this.completions = {
      create: this.#createTextCompletion.bind(this),
    };
    this.responses = {
      create: this.#createResponse.bind(this),
    };
  }

  async #request(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(this.#defaultHeaders);
    headers.set("authorization", `Bearer ${this.#apiKey}`);
    if (init.body !== undefined && init.body !== null)
      headers.set("content-type", "application/json");

    const response = await this.#fetch(`${this.#baseURL}${path}`, {
      ...init,
      headers,
    });
    if (!response.ok) throw await toWheelRouterError(response);
    return response;
  }

  async #listModels(options?: RequestOptions): Promise<ModelListResponse> {
    const response = await this.#request("/models", {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isModelListResponse);
  }

  async #countModels(
    query: ModelCountRequest = {},
    options?: RequestOptions,
  ): Promise<ModelCountResponse> {
    const parameters = new URLSearchParams();
    for (const key of MODEL_COUNT_QUERY_KEYS) {
      const value = query[key];
      if (value === undefined) continue;
      const validNumber =
        (key === "max_input_price" || key === "max_output_price") &&
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0;
      const validInteger =
        key === "min_context" &&
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 1;
      const validString =
        key !== "max_input_price" &&
        key !== "max_output_price" &&
        key !== "min_context" &&
        typeof value === "string";
      if (!validNumber && !validInteger && !validString) {
        throw new TypeError("Invalid model count query");
      }
      parameters.set(key, String(value));
    }
    const suffix = parameters.size === 0 ? "" : `?${parameters.toString()}`;
    const response = await this.#request(`/models/count${suffix}`, {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isModelCountResponse);
  }

  async #listModelEndpoints(
    author: string,
    slug: string,
    query: ModelEndpointsRequest = {},
    options?: RequestOptions,
  ): Promise<ModelEndpointsResponse> {
    const encodedAuthor = encodeModelPathSegment(author);
    const encodedSlug = encodeModelPathSegment(slug);
    const parameters = new URLSearchParams();
    for (const key of MODEL_ENDPOINT_QUERY_KEYS) {
      const value = query[key];
      if (value === undefined) continue;
      const valid =
        (key === "provider" && typeof value === "string") ||
        (key === "status" &&
          (value === "available" ||
            value === "unavailable" ||
            value === 0 ||
            value === -1)) ||
        ((key === "zdr" || key === "byok" || key === "shared_credits") &&
          typeof value === "boolean") ||
        (key === "data_policy" &&
          (value === "standard" ||
            value === "configurable" ||
            value === "zero-data-retention"));
      if (!valid) throw new TypeError("Invalid model endpoints query");
      parameters.set(key, String(value));
    }
    const suffix = parameters.size === 0 ? "" : `?${parameters.toString()}`;
    const response = await this.#request(
      `/models/${encodedAuthor}/${encodedSlug}/endpoints${suffix}`,
      {
        method: "GET",
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
      },
    );
    return parseJsonResponse(response, isModelEndpointsResponse);
  }

  async #listProviders(
    options?: RequestOptions,
  ): Promise<ProviderListResponse> {
    const response = await this.#request("/providers", {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isProviderListResponse);
  }

  async #listZdrEndpoints(
    options?: RequestOptions,
  ): Promise<ZdrEndpointListResponse> {
    const response = await this.#request("/endpoints/zdr", {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isZdrEndpointListResponse);
  }

  async #getCurrentKey(options?: RequestOptions): Promise<CurrentKeyResponse> {
    const response = await this.#request("/key", {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isCurrentKeyResponse);
  }

  async #listManagedKeys(
    query: ManagedKeyListRequest = {},
    options?: RequestOptions,
  ): Promise<ManagedKeyListResponse> {
    const parameters = new URLSearchParams();
    for (const key of MANAGED_KEY_LIST_QUERY_KEYS) {
      const value = query[key];
      if (value === undefined) continue;
      const valid =
        (key === "include_disabled" && typeof value === "boolean") ||
        (key === "status" &&
          (value === "active" ||
            value === "disabled" ||
            value === "expired" ||
            value === "all")) ||
        (key === "offset" && Number.isInteger(value) && Number(value) >= 0) ||
        (key === "limit" &&
          Number.isInteger(value) &&
          Number(value) >= 1 &&
          Number(value) <= 100) ||
        (key === "workspace_id" &&
          typeof value === "string" &&
          value.length > 0 &&
          value === value.trim() &&
          value.length <= 256 &&
          !/\p{Cc}/u.test(value));
      if (!valid) throw new TypeError("Invalid managed keys query");
      parameters.set(key, String(value));
    }
    const suffix = parameters.size === 0 ? "" : `?${parameters.toString()}`;
    const response = await this.#request(`/keys${suffix}`, {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isManagedKeyListResponse);
  }

  async #getManagedKey(
    id: string,
    options?: RequestOptions,
  ): Promise<ManagedKeyResponse> {
    const encodedId = encodeManagedKeyId(id);
    const response = await this.#request(`/keys/${encodedId}`, {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isManagedKeyResponse);
  }

  async #createManagedKey(
    body: ManagedKeyCreateRequest,
    options?: RequestOptions,
  ): Promise<ManagedKeyCreateResponse> {
    validateManagedKeyCreateRequest(body);
    const response = await this.#request("/keys", {
      method: "POST",
      body: JSON.stringify(body),
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isManagedKeyCreateResponse);
  }

  async #updateManagedKey(
    id: string,
    body: ManagedKeyUpdateRequest,
    options?: RequestOptions,
  ): Promise<ManagedKeyResponse> {
    const encodedId = encodeManagedKeyId(id);
    validateManagedKeyUpdateRequest(body);
    const response = await this.#request(`/keys/${encodedId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isManagedKeyResponse);
  }

  async #revokeManagedKey(
    id: string,
    options?: RequestOptions,
  ): Promise<ManagedKeyRevokeResponse> {
    const encodedId = encodeManagedKeyId(id);
    const response = await this.#request(`/keys/${encodedId}`, {
      method: "DELETE",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isManagedKeyRevokeResponse);
  }

  async #getCredits(options?: RequestOptions): Promise<CreditsResponse> {
    const response = await this.#request("/credits", {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isCreditsResponse);
  }

  async #listActivity(
    query: ActivityListRequest = {},
    options?: RequestOptions,
  ): Promise<ActivityListResponse> {
    const parameters = new URLSearchParams();
    for (const key of [
      "date",
      "api_key_hash",
      "user_id",
      "endpoint",
      "limit",
      "page",
    ] as const) {
      const value = query[key];
      if (value === undefined) continue;
      if (typeof value !== "string") {
        throw new TypeError("Invalid activity query");
      }
      parameters.set(key, value);
    }
    const suffix = parameters.size === 0 ? "" : `?${parameters.toString()}`;
    const response = await this.#request(`/activity${suffix}`, {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isActivityListResponse);
  }

  async #getGeneration(
    id: string,
    options?: RequestOptions,
  ): Promise<GenerationResponse> {
    if (
      typeof id !== "string" ||
      id.length === 0 ||
      id !== id.trim() ||
      id.length > MAX_GENERATION_ID_LENGTH ||
      /\p{Cc}/u.test(id)
    ) {
      throw new TypeError("Invalid generation id");
    }
    const parameters = new URLSearchParams({ id });
    const response = await this.#request(
      `/generation?${parameters.toString()}`,
      {
        method: "GET",
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
      },
    );
    return parseJsonResponse(response, isGenerationResponse);
  }

  async #getResponseCacheAnalytics(
    options?: RequestOptions,
  ): Promise<ResponseCacheAnalyticsResponse> {
    const response = await this.#request("/cache/analytics", {
      method: "GET",
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isResponseCacheAnalyticsResponse);
  }

  async #createChatCompletion(
    body: ChatCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<ChatCompletionEvent>>;
  async #createChatCompletion(
    body: ChatCompletionRequest,
    options?: RequestOptions,
  ): Promise<ChatCompletionResponse>;
  async #createChatCompletion(
    body: ChatCompletionRequest | ChatCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<ChatCompletionResponse | AsyncIterable<ChatCompletionEvent>> {
    const response = await this.#request("/chat/completions", {
      method: "POST",
      body: JSON.stringify(body),
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });

    if (body.stream === true) {
      if (response.body === null) {
        throw new WheelRouterError("Streaming response has no body", {
          status: response.status,
          code: "missing_response_body",
        });
      }
      return parseServerSentEvents(response.body, isChatCompletionEvent);
    }

    return parseJsonResponse(response, isChatCompletionResponse);
  }

  async #createEmbedding(
    body: EmbeddingRequest,
    options?: RequestOptions,
  ): Promise<EmbeddingResponse> {
    const response = await this.#request("/embeddings", {
      method: "POST",
      body: JSON.stringify(body),
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });
    return parseJsonResponse(response, isEmbeddingResponse);
  }

  async #createTextCompletion(
    body: TextCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<TextCompletionEvent>>;
  async #createTextCompletion(
    body: TextCompletionRequest,
    options?: RequestOptions,
  ): Promise<TextCompletionResponse>;
  async #createTextCompletion(
    body: TextCompletionRequest | TextCompletionStreamRequest,
    options?: RequestOptions,
  ): Promise<TextCompletionResponse | AsyncIterable<TextCompletionEvent>> {
    const response = await this.#request("/completions", {
      method: "POST",
      body: JSON.stringify(body),
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });

    if (body.stream === true) {
      if (response.body === null) {
        throw new WheelRouterError("Streaming response has no body", {
          status: response.status,
          code: "missing_response_body",
        });
      }
      return parseServerSentEvents(response.body, isTextCompletionEvent);
    }

    return parseJsonResponse(response, isTextCompletionResponse);
  }

  async #createResponse(
    body: ResponseStreamRequest,
    options?: RequestOptions,
  ): Promise<AsyncIterable<ResponseEvent>>;
  async #createResponse(
    body: ResponseRequest,
    options?: RequestOptions,
  ): Promise<ResponseObject>;
  async #createResponse(
    body: ResponseRequest | ResponseStreamRequest,
    options?: RequestOptions,
  ): Promise<ResponseObject | AsyncIterable<ResponseEvent>> {
    const response = await this.#request("/responses", {
      method: "POST",
      body: JSON.stringify(body),
      ...(options?.signal === undefined ? {} : { signal: options.signal }),
    });

    if (body.stream === true) {
      if (response.body === null) {
        throw new WheelRouterError("Streaming response has no body", {
          status: response.status,
          code: "missing_response_body",
        });
      }
      return parseServerSentEvents(response.body, isResponseEvent);
    }

    return parseJsonResponse(response, isResponseObject);
  }
}
