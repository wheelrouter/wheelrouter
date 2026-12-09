import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";

const { values: options } = parseArgs({
  options: { "official-file": { type: "string" } },
  strict: true,
});

const OPENROUTER_OPENAPI_URL = "https://openrouter.ai/openapi.json";
const HTTP_METHODS = new Set(["delete", "get", "patch", "post", "put"]);
const LOCAL_RESPONSE_DATA_REQUIRED_FIELD_EXTENSIONS: Record<string, Array<string>> = {
  "GET /datasets/app-rankings": [
    "top_model",
    "top_model_tokens",
    "top_provider",
    "top_provider_tokens",
  ],
};

type OpenApiPathItem = Record<string, unknown>;
type OpenApiDocument = {
  components?: {
    schemas?: Record<string, JsonSchema>;
    securitySchemes?: Record<string, unknown>;
  };
  paths: Record<string, OpenApiPathItem>;
};
type JsonSchema = {
  $ref?: string;
  content?: Record<string, { schema?: JsonSchema }>;
  default?: unknown;
  deprecated?: boolean;
  discriminator?: { mapping?: Record<string, string>; propertyName?: string };
  enum?: Array<unknown>;
  format?: string;
  allOf?: Array<JsonSchema>;
  anyOf?: Array<JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  oneOf?: Array<JsonSchema>;
  items?: JsonSchema;
  maxItems?: number;
  maxLength?: number;
  minItems?: number;
  minLength?: number;
  minimum?: number;
  nullable?: boolean;
  properties?: Record<string, JsonSchema>;
  required?: Array<string>;
  schema?: JsonSchema;
  type?: string | Array<string>;
  "x-speakeasy-deprecation-message"?: unknown;
  "x-speakeasy-unknown-values"?: unknown;
};
type OpenApiOperation = {
  operationId?: unknown;
  parameters?: Array<OpenApiParameter>;
  requestBody?: JsonSchema;
  responses?: Record<string, JsonSchema>;
  security?: unknown;
  summary?: unknown;
  tags?: unknown;
};
type OpenApiParameter = {
  in?: string;
  name?: string;
  required?: boolean;
  schema?: JsonSchema;
};

const localDocument = createOpenApiDocument(
  "http://localhost:3000",
) as OpenApiDocument;
const officialDocument: OpenApiDocument = await fetchOfficialOpenApi();
const failures: Array<string> = [];

for (const [path, officialPathItem] of Object.entries(
  officialDocument.paths as Record<string, OpenApiPathItem>,
)) {
  const localPathItem = localDocument.paths[path] as
    | OpenApiPathItem
    | undefined;

  if (!localPathItem) {
    failures.push(`Missing path ${path}`);
    continue;
  }

  for (const method of extractMethods(officialPathItem)) {
    const localOperation = localPathItem[method] as
      | { operationId?: unknown }
      | undefined;
    const officialOperation = officialPathItem[method] as
      | { operationId?: unknown }
      | undefined;

    if (!localOperation) {
      failures.push(`Missing ${method.toUpperCase()} ${path}`);
      continue;
    }

    if (
      typeof officialOperation?.operationId === "string" &&
      localOperation.operationId !== officialOperation.operationId
    ) {
      failures.push(
        `${method.toUpperCase()} ${path} operationId mismatch: expected ${
          officialOperation.operationId
        }, got ${String(localOperation.operationId)}`,
      );
    }
  }
}

assertProviderCoreFields();
assertModelCoreFields();
assertModelEndpointCoreFields();
assertZdrEndpointCoreFields();
assertModelCountCoreFields();
assertModelParameterContracts();
assertGenerationCoreFields();
assertActivityCoreFields();
assertActivityParameterContracts();
assertKeyCoreFields();
assertByokCoreFields();
assertCreditsCoreFields();
assertKeyResponseContracts();
assertKeyAndGenerationParameterContracts();
assertAuthKeyCodeContracts();
assertKeyManagementRequestContracts();
assertChatRequestFields();
assertProviderPreferencesFields();
assertChatUsageFields();
assertReasoningDetailContracts();
assertSharedComponentRequiredEnumContracts();
assertInferenceMediaTypeContracts();
assertInferenceHeaderContracts();
assertInferenceRequestRequiredContracts();
assertJsonRequestShapeContracts();
assertJsonResponseRequiredContracts();
assertResponseStatusContracts();
assertResponseContentTypeContracts();
assertOperationMetadataContracts();
assertSecuritySchemeContracts();
assertAudioVideoCoreContracts();
assertManagementParameterContracts();
assertManagementRequestRequiredContracts();

if (failures.length > 0) {
  console.error("OpenRouter OpenAPI parity check failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log(
  `OpenRouter OpenAPI parity check passed: ${
    Object.keys(officialDocument.paths).length
  } official paths covered.`,
);

async function fetchOfficialOpenApi(): Promise<OpenApiDocument> {
  let document: { paths?: unknown };
  if (options["official-file"]) {
    document = JSON.parse(readFileSync(options["official-file"], "utf8")) as { paths?: unknown };
  } else {
    const response = await fetch(OPENROUTER_OPENAPI_URL);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch ${OPENROUTER_OPENAPI_URL}: HTTP ${response.status}`,
      );
    }
    document = (await response.json()) as { paths?: unknown };
  }

  if (!document.paths || typeof document.paths !== "object") {
    throw new Error(
      "OpenRouter OpenAPI document did not include a paths object.",
    );
  }

  return document as OpenApiDocument;
}

function extractMethods(pathItem: OpenApiPathItem) {
  return Object.keys(pathItem).filter((key) => HTTP_METHODS.has(key));
}

function assertProviderCoreFields() {
  const providerProperties =
    responseSchema("/providers")?.properties?.data?.items?.properties;

  for (const field of [
    "slug",
    "name",
    "datacenters",
    "headquarters",
    "privacy_policy_url",
    "terms_of_service_url",
    "status_page_url",
  ]) {
    if (!providerProperties?.[field]) {
      failures.push(`Provider schema is missing official field ${field}`);
    }
  }
}

function assertModelCoreFields() {
  const localModelResponse = responseSchema("/models");
  const officialModelResponse = resolveSchema(
    officialDocument,
    responseSchema("/models", officialDocument),
  );
  const modelProperties = localModelResponse?.properties?.data?.items;
  const properties = modelProperties?.properties;

  assertSameStringList(
    "GET /models response required fields",
    officialModelResponse?.required ?? [],
    localModelResponse?.required ?? [],
  );

  if (localModelResponse?.properties?.object) {
    failures.push(
      "/models must use the official OpenRouter data-only envelope",
    );
  }

  for (const field of [
    "id",
    "canonical_slug",
    "name",
    "created",
    "pricing",
    "context_length",
    "architecture",
    "top_provider",
    "per_request_limits",
    "supported_parameters",
    "default_parameters",
    "supported_voices",
    "links",
    "knowledge_cutoff",
    "expiration_date",
    "hugging_face_id",
  ]) {
    if (!properties?.[field]) {
      failures.push(`Model schema is missing official field ${field}`);
    }
  }

  for (const requiredField of [
    "id",
    "canonical_slug",
    "name",
    "created",
    "pricing",
    "context_length",
    "architecture",
    "top_provider",
    "per_request_limits",
    "supported_parameters",
    "default_parameters",
    "supported_voices",
    "links",
  ]) {
    if (!modelProperties?.required?.includes(requiredField)) {
      failures.push(`Model schema required list is missing ${requiredField}`);
    }
  }

  assertPricingFields(properties?.pricing, "Model pricing schema");
  assertModelMetadataSchemas(properties ?? {});
  assertSameStringList(
    "Model architecture required fields",
    officialDocument.components?.schemas?.ModelArchitecture?.required ?? [],
    (properties?.architecture as JsonSchema | undefined)?.required ?? [],
  );
}

function assertModelMetadataSchemas(properties: Record<string, JsonSchema>) {
  assertSameStringList(
    "Model top_provider required fields",
    officialDocument.components?.schemas?.TopProviderInfo?.required ?? [],
    properties.top_provider?.required ?? [],
  );
  assertSchemaHasFields(
    "Model top_provider schema",
    properties.top_provider,
    ["context_length", "is_moderated", "max_completion_tokens"],
  );

  assertSameStringList(
    "Model per_request_limits required fields",
    officialDocument.components?.schemas?.PerRequestLimits?.required ?? [],
    properties.per_request_limits?.required ?? [],
  );
  assertSchemaHasFields(
    "Model per_request_limits schema",
    properties.per_request_limits,
    ["prompt_tokens", "completion_tokens"],
  );

  assertSchemaHasFields(
    "Model default_parameters schema",
    properties.default_parameters,
    [
      "frequency_penalty",
      "presence_penalty",
      "repetition_penalty",
      "temperature",
      "top_k",
      "top_p",
    ],
  );
}

function assertModelEndpointCoreFields() {
  const localResponse = responseSchema("/models/{author}/{slug}/endpoints");
  const officialResponse = resolveSchema(
    officialDocument,
    responseSchema("/models/{author}/{slug}/endpoints", officialDocument),
  );

  assertSameStringList(
    "GET /models/{author}/{slug}/endpoints response required fields",
    officialResponse?.required ?? [],
    localResponse?.required ?? [],
  );

  const localData = localResponse?.properties?.data;
  const officialData = resolveSchema(
    officialDocument,
    officialResponse?.properties?.data,
  );

  assertSameStringList(
    "GET /models/{author}/{slug}/endpoints data required fields",
    officialData?.required ?? [],
    localData?.required ?? [],
  );

  const localEndpoint = endpointItemSchema(localData);
  const officialEndpoint = resolveSchema(
    officialDocument,
    endpointItemSchema(officialData),
  );

  assertSameStringList(
    "GET /models/{author}/{slug}/endpoints endpoint required fields",
    officialEndpoint?.required ?? [],
    localEndpoint?.required ?? [],
  );

  const localStatus = localEndpoint?.properties?.status;
  const officialStatus = resolveSchema(
    officialDocument,
    officialEndpoint?.properties?.status,
  );

  assertSameStringList(
    "GET /models/{author}/{slug}/endpoints status enum",
    (officialStatus?.enum ?? []).map(String),
    (localStatus?.enum ?? []).map(String),
  );

  assertPricingFields(
    localEndpoint?.properties?.pricing,
    "Model endpoint pricing schema",
  );
  assertPercentileStatsFields(
    localEndpoint?.properties?.latency_last_30m,
    "Model endpoint latency_last_30m schema",
  );
  assertPercentileStatsFields(
    localEndpoint?.properties?.throughput_last_30m,
    "Model endpoint throughput_last_30m schema",
  );

  assertSameStringList(
    "Model endpoint architecture required fields",
    architectureRequiredFields(
      officialDocument.components?.schemas?.ListEndpointsResponse?.properties
        ?.architecture,
    ),
    localData?.properties?.architecture?.required ?? [],
  );
}

function assertZdrEndpointCoreFields() {
  const localResponse = responseSchema("/endpoints/zdr");
  const officialResponse = resolveSchema(
    officialDocument,
    responseSchema("/endpoints/zdr", officialDocument),
  );
  const localEndpoint = localResponse?.properties?.data?.items;
  const officialEndpoint = resolveSchema(
    officialDocument,
    officialResponse?.properties?.data?.items,
  );

  assertSameStringList(
    "GET /endpoints/zdr endpoint required fields",
    officialEndpoint?.required ?? [],
    localEndpoint?.required ?? [],
  );
  assertSchemaHasFields(
    "GET /endpoints/zdr endpoint schema",
    localEndpoint,
    Object.keys(officialEndpoint?.properties ?? {}),
  );
  assertPricingFields(
    localEndpoint?.properties?.pricing,
    "ZDR endpoint pricing schema",
  );
  assertPercentileStatsFields(
    localEndpoint?.properties?.latency_last_30m,
    "ZDR endpoint latency_last_30m schema",
  );
  assertPercentileStatsFields(
    localEndpoint?.properties?.throughput_last_30m,
    "ZDR endpoint throughput_last_30m schema",
  );
}

function assertModelCountCoreFields() {
  const localResponse = responseSchema("/models/count");
  const officialResponse = resolveSchema(
    officialDocument,
    responseSchema("/models/count", officialDocument),
  );

  assertSameStringList(
    "GET /models/count response required fields",
    officialResponse?.required ?? [],
    localResponse?.required ?? [],
  );

  const localData = localResponse?.properties?.data;
  const officialData = resolveSchema(
    officialDocument,
    officialResponse?.properties?.data,
  );

  assertSameStringList(
    "GET /models/count data required fields",
    officialData?.required ?? [],
    localData?.required ?? [],
  );

  if (!localData?.properties?.count) {
    failures.push("Models count schema is missing official field count");
  }
}

function assertModelParameterContracts() {
  for (const [path, method] of [
    ["/models", "get"],
    ["/models/count", "get"],
    ["/models/user", "get"],
    ["/models/{author}/{slug}/endpoints", "get"],
  ] as const) {
    assertOperationParameters(path, method);
  }
}

function assertGenerationCoreFields() {
  const generation = responseSchema("/generation")?.properties?.data as
    | {
        properties?: Record<string, unknown>;
        required?: Array<string>;
      }
    | undefined;

  for (const field of [
    "id",
    "upstream_id",
    "total_cost",
    "cache_discount",
    "upstream_inference_cost",
    "created_at",
    "model",
    "app_id",
    "streamed",
    "cancelled",
    "provider_name",
    "latency",
    "moderation_latency",
    "generation_time",
    "finish_reason",
    "service_tier",
    "tokens_prompt",
    "tokens_completion",
    "native_tokens_prompt",
    "native_tokens_completion",
    "native_tokens_completion_images",
    "native_tokens_reasoning",
    "native_tokens_cached",
    "num_media_prompt",
    "num_input_audio_prompt",
    "num_media_completion",
    "num_search_results",
    "num_fetches",
    "web_search_engine",
    "origin",
    "usage",
    "is_byok",
    "native_finish_reason",
    "external_user",
    "api_type",
    "router",
    "provider_responses",
    "user_agent",
    "http_referer",
  ]) {
    if (!generation?.properties?.[field]) {
      failures.push(`Generation schema is missing official field ${field}`);
    }
    if (!generation?.required?.includes(field)) {
      failures.push(`Generation schema required list is missing ${field}`);
    }
  }

  for (const field of [
    "request_id",
    "response_cache_source_id",
    "session_id",
  ]) {
    if (!generation?.properties?.[field]) {
      failures.push(`Generation schema is missing official field ${field}`);
    }
  }
}

function assertActivityCoreFields() {
  const activity = responseSchema("/activity")?.properties?.data as
    | {
        items?: {
          properties?: Record<string, unknown>;
          required?: Array<string>;
        };
      }
    | undefined;
  const properties = activity?.items?.properties;

  for (const field of [
    "byok_usage_inference",
    "completion_tokens",
    "date",
    "endpoint_id",
    "model",
    "model_permaslug",
    "prompt_tokens",
    "provider_name",
    "reasoning_tokens",
    "requests",
    "usage",
  ]) {
    if (!properties?.[field]) {
      failures.push(`Activity schema is missing official field ${field}`);
    }
    if (!activity?.items?.required?.includes(field)) {
      failures.push(`Activity schema required list is missing ${field}`);
    }
  }
}

function assertActivityParameterContracts() {
  assertOperationParameters("/activity", "get");
}

function assertKeyCoreFields() {
  const currentKey = responseSchema("/key")?.properties?.data as
    | {
        properties?: Record<string, unknown>;
      }
    | undefined;
  const managedKey = (
    responseSchema("/keys")?.properties?.data as
      | {
          items?: {
            properties?: Record<string, unknown>;
          };
        }
      | undefined
  )?.items;

  for (const field of [
    "label",
    "creator_user_id",
    "expires_at",
    "usage",
    "usage_daily",
    "usage_weekly",
    "usage_monthly",
    "limit",
    "limit_remaining",
    "limit_reset",
    "rate_limit",
    "is_free_tier",
    "is_management_key",
    "is_provisioning_key",
    "include_byok_in_limit",
    "byok_usage",
    "byok_usage_daily",
    "byok_usage_weekly",
    "byok_usage_monthly",
  ]) {
    if (!currentKey?.properties?.[field]) {
      failures.push(`Current key schema is missing official field ${field}`);
    }
  }

  for (const field of [
    "created_at",
    "disabled",
    "hash",
    "name",
    "updated_at",
    "workspace_id",
  ]) {
    if (!managedKey?.properties?.[field]) {
      failures.push(`Managed key schema is missing official field ${field}`);
    }
  }
}

function assertKeyResponseContracts() {
  assertJsonResponseFields("/auth/keys", "post", ["key", "user_id"]);
  assertJsonResponseFields("/auth/keys/code", "post", ["data"]);
  assertJsonResponseFields("/keys/{hash}", "delete", ["deleted"]);
  assertJsonResponseFields("/keys/{hash}", "get", ["data"]);
  assertJsonResponseFields("/keys/{hash}", "patch", ["data"]);
  assertJsonResponseFields("/chat/completions", "post", [
    "service_tier",
    "system_fingerprint",
  ]);
}

function assertByokCoreFields() {
  const byok = (
    responseSchema("/byok")?.properties?.data as
      | {
          items?: {
            properties?: Record<string, unknown>;
            required?: Array<string>;
          };
        }
      | undefined
  )?.items;
  const properties = byok?.properties;

  for (const field of [
    "allowed_api_key_hashes",
    "allowed_models",
    "allowed_user_ids",
    "created_at",
    "disabled",
    "id",
    "is_fallback",
    "label",
    "name",
    "provider",
    "sort_order",
    "workspace_id",
  ]) {
    if (!properties?.[field]) {
      failures.push(`BYOK schema is missing official field ${field}`);
    }
  }
}

function assertCreditsCoreFields() {
  const localCredits = responseSchema("/credits");
  const officialCredits = resolveSchema(
    officialDocument,
    responseSchema("/credits", officialDocument),
  );

  assertSameStringList(
    "GET /credits response required fields",
    officialCredits?.required ?? [],
    localCredits?.required ?? [],
  );

  const localData = localCredits?.properties?.data;
  const officialData = resolveSchema(
    officialDocument,
    officialCredits?.properties?.data,
  );

  assertSameStringList(
    "GET /credits data required fields",
    officialData?.required ?? [],
    localData?.required ?? [],
  );

  for (const field of ["total_credits", "total_usage"]) {
    if (!localData?.properties?.[field]) {
      failures.push(`Credits schema is missing official field ${field}`);
    }
  }
}

function assertKeyAndGenerationParameterContracts() {
  for (const [path, method] of [
    ["/generation", "get"],
    ["/generation/content", "get"],
    ["/keys", "get"],
    ["/keys/{hash}", "delete"],
    ["/keys/{hash}", "get"],
    ["/keys/{hash}", "patch"],
  ] as const) {
    assertOperationParameters(path, method);
  }
}

function assertAuthKeyCodeContracts() {
  assertJsonRequestRequiredFields("/auth/keys/code", "post");
  assertSchemaProperties("/auth/keys/code", "post", [
    "callback_url",
    "code_challenge",
    "code_challenge_method",
    "expires_at",
    "key_label",
    "limit",
    "spawn_agent",
    "spawn_cloud",
    "usage_limit_type",
    "workspace_id",
  ]);
  assertSchemaProperties("/auth/keys", "post", [
    "code",
    "code_challenge_method",
    "code_verifier",
  ]);
}

function assertKeyManagementRequestContracts() {
  assertSchemaProperties("/keys", "post", [
    "creator_user_id",
    "expires_at",
    "include_byok_in_limit",
    "limit",
    "limit_reset",
    "name",
    "workspace_id",
  ]);
}

function assertPricingFields(schema: JsonSchema | undefined, label: string) {
  assertSchemaHasFields(label, schema, [
    "prompt",
    "completion",
    "request",
    "image",
    "image_output",
    "image_token",
    "audio",
    "audio_output",
    "input_audio_cache",
    "input_cache_read",
    "input_cache_write",
    "internal_reasoning",
    "web_search",
    "discount",
  ]);
}

function assertPercentileStatsFields(
  schema: JsonSchema | undefined,
  label: string,
) {
  assertSameStringList(
    `${label} required fields`,
    officialDocument.components?.schemas?.PercentileStats?.required ?? [],
    schema?.required ?? [],
  );
  assertSchemaHasFields(label, schema, ["p50", "p75", "p90", "p99"]);
}

function assertSchemaHasFields(
  label: string,
  schema: JsonSchema | undefined,
  fields: Array<string>,
) {
  const properties = schema?.properties ?? {};

  for (const field of fields) {
    if (!properties[field]) {
      failures.push(`${label} is missing OpenRouter field ${field}`);
    }
  }
}

function assertChatRequestFields() {
  const localRequest = resolveSchema(
    localDocument,
    localDocument.components?.schemas?.ChatCompletionRequest,
  );
  const officialRequest = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.ChatRequest,
  );

  for (const field of Object.keys(officialRequest?.properties ?? {})) {
    if (!localRequest?.properties?.[field]) {
      failures.push(`Chat request schema is missing official field ${field}`);
    }
  }

  const localOnlyFields = Object.keys(localRequest?.properties ?? {}).filter(
    (field) => !officialRequest?.properties?.[field],
  );

  if (localOnlyFields.length > 0) {
    failures.push(
      `Chat request schema exposes non-OpenRouter fields: ${localOnlyFields
        .sort()
        .join(", ")}`,
    );
  }

  if (
    !officialRequest?.properties?.transforms &&
    localRequest?.properties?.transforms
  ) {
    failures.push(
      "Chat request schema must not expose legacy transforms when OpenRouter omits it",
    );
  }

  assertChatRequestReferencedComponents(officialRequest, localRequest);

  assertSameStringList(
    "Chat request modalities enum",
    officialRequest?.properties?.modalities?.items?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
    localRequest?.properties?.modalities?.items?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
  );
  if (
    localRequest?.properties?.modalities?.items?.[
      "x-speakeasy-unknown-values"
    ] !==
    officialRequest?.properties?.modalities?.items?.[
      "x-speakeasy-unknown-values"
    ]
  ) {
    failures.push("Chat request modalities unknown-values extension mismatch");
  }

  assertSameStringList(
    "Chat request stop variants",
    stopVariantTypes(officialRequest?.properties?.stop),
    stopVariantTypes(localRequest?.properties?.stop),
  );
  if (
    localRequest?.properties?.stop?.anyOf?.[1]?.maxItems !==
    officialRequest?.properties?.stop?.anyOf?.[1]?.maxItems
  ) {
    failures.push("Chat request stop array maxItems mismatch");
  }
  if (
    localRequest?.properties?.stop?.anyOf?.[1]?.items?.type !==
    officialRequest?.properties?.stop?.anyOf?.[1]?.items?.type
  ) {
    failures.push("Chat request stop array item type mismatch");
  }

  for (const field of [
    "frequency_penalty",
    "logit_bias",
    "max_completion_tokens",
    "max_tokens",
    "presence_penalty",
    "seed",
    "temperature",
    "top_logprobs",
    "top_p",
  ]) {
    assertSameSchemaScalars(
      `Chat request ${field}`,
      officialRequest?.properties?.[field],
      localRequest?.properties?.[field],
    );
  }

  assertSameStringList(
    "Chat request service_tier enum",
    officialRequest?.properties?.service_tier?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
    localRequest?.properties?.service_tier?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
  );
  if (
    localRequest?.properties?.service_tier?.["x-speakeasy-unknown-values"] !==
    officialRequest?.properties?.service_tier?.["x-speakeasy-unknown-values"]
  ) {
    failures.push("Chat request service_tier unknown-values extension mismatch");
  }

  for (const field of [
    "cache_control",
    "debug",
    "image_config",
    "model",
    "models",
    "provider",
    "route",
    "stop_server_tools_when",
    "stream_options",
    "tool_choice",
    "trace",
  ]) {
    if (
      localRequest?.properties?.[field]?.$ref !==
      officialRequest?.properties?.[field]?.$ref
    ) {
      failures.push(`Chat request ${field} ref mismatch`);
    }
  }

  assertSameSchemaScalars(
    "Chat request metadata",
    officialRequest?.properties?.metadata,
    localRequest?.properties?.metadata,
  );
  if (
    localRequest?.properties?.metadata?.additionalProperties &&
    typeof localRequest.properties.metadata.additionalProperties === "object" &&
    "maxLength" in localRequest.properties.metadata.additionalProperties
  ) {
    failures.push("Chat request metadata must not expose local maxLength");
  }
  if ("maxProperties" in (localRequest?.properties?.metadata ?? {})) {
    failures.push("Chat request metadata must not expose local maxProperties");
  }

  if (
    localRequest?.properties?.messages?.items?.$ref !==
    officialRequest?.properties?.messages?.items?.$ref
  ) {
    failures.push("Chat request messages item ref mismatch");
  }
  const officialMessages = officialDocument.components?.schemas?.ChatMessages;
  const localMessages = localDocument.components?.schemas?.ChatMessages;
  assertSameStringList(
    "ChatMessages discriminator roles",
    Object.keys(officialMessages?.discriminator?.mapping ?? {}),
    Object.keys(localMessages?.discriminator?.mapping ?? {}),
  );
  assertSameStringList(
    "ChatMessages schema refs",
    officialMessages?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
    localMessages?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
  );
  const officialContentItems =
    officialDocument.components?.schemas?.ChatContentItems;
  const localContentItems = localDocument.components?.schemas?.ChatContentItems;
  assertSameStringList(
    "ChatContentItems discriminator types",
    Object.keys(officialContentItems?.discriminator?.mapping ?? {}),
    Object.keys(localContentItems?.discriminator?.mapping ?? {}),
  );
  assertSameStringList(
    "ChatContentItems schema refs",
    officialContentItems?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
    localContentItems?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
  );

  if (localRequest?.properties?.plugins?.type !== officialRequest?.properties?.plugins?.type) {
    failures.push("Chat request plugins type mismatch");
  }
  const officialPluginItem = officialRequest?.properties?.plugins
    ?.items as JsonSchema | undefined;
  const localPluginItem = localRequest?.properties?.plugins
    ?.items as JsonSchema | undefined;
  assertSameStringList(
    "Chat request plugin discriminator ids",
    Object.keys(officialPluginItem?.discriminator?.mapping ?? {}),
    Object.keys(localPluginItem?.discriminator?.mapping ?? {}),
  );
  assertSameStringList(
    "Chat request plugin schema refs",
    officialPluginItem?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
    localPluginItem?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
  );
  if (
    localPluginItem?.discriminator?.propertyName !==
    officialPluginItem?.discriminator?.propertyName
  ) {
    failures.push("Chat request plugin discriminator propertyName mismatch");
  }

  const officialImageConfig = resolveSchema(
    officialDocument,
    officialRequest?.properties?.image_config,
  );
  const localImageConfig = resolveSchema(
    localDocument,
    localRequest?.properties?.image_config,
  );
  if (localImageConfig?.type !== officialImageConfig?.type) {
    failures.push("Chat request image_config type mismatch");
  }
  assertSameStringList(
    "Chat request image_config value types",
    officialImageConfig?.additionalProperties &&
      typeof officialImageConfig.additionalProperties === "object"
      ? officialImageConfig.additionalProperties.anyOf
          ?.map((schema) => schema.type)
          .filter((value): value is string => typeof value === "string") ?? []
      : [],
    localImageConfig?.additionalProperties &&
      typeof localImageConfig.additionalProperties === "object"
      ? localImageConfig.additionalProperties.anyOf
          ?.map((schema) => schema.type)
          .filter((value): value is string => typeof value === "string") ?? []
      : [],
  );
  assertSameJson(
    "Chat request image_config value schemas",
    officialImageConfig?.additionalProperties &&
      typeof officialImageConfig.additionalProperties === "object"
      ? officialImageConfig.additionalProperties.anyOf ?? []
      : [],
    localImageConfig?.additionalProperties &&
      typeof localImageConfig.additionalProperties === "object"
      ? localImageConfig.additionalProperties.anyOf ?? []
      : [],
  );

  const officialReasoning = officialRequest?.properties?.reasoning;
  const localReasoning = localRequest?.properties?.reasoning;
  const localOnlyReasoningFields = Object.keys(
    localReasoning?.properties ?? {},
  ).filter((field) => !officialReasoning?.properties?.[field]);

  if (localOnlyReasoningFields.length > 0) {
    failures.push(
      `Chat request reasoning exposes non-OpenRouter fields: ${localOnlyReasoningFields
        .sort()
        .join(", ")}`,
    );
  }

  const officialReasoningEffort = officialReasoning?.properties?.effort;
  const localReasoningEffort = localReasoning?.properties?.effort;
  assertSameStringList(
    "Chat request reasoning.effort enum",
    (officialReasoningEffort?.enum ?? []).map(String),
    (localReasoningEffort?.enum ?? []).map(String),
  );
  if (
    localReasoningEffort?.["x-speakeasy-unknown-values"] !==
    officialReasoningEffort?.["x-speakeasy-unknown-values"]
  ) {
    failures.push("Chat request reasoning.effort unknown-values extension mismatch");
  }
  const officialReasoningSummary = resolveSchema(
    officialDocument,
    officialReasoning?.properties?.summary,
  );
  const localReasoningSummary = localReasoning?.properties?.summary;
  assertSameStringList(
    "Chat request reasoning.summary enum",
    (officialReasoningSummary?.enum ?? []).map(String),
    (localReasoningSummary?.enum ?? []).map(String),
  );
  if (
    localReasoningSummary?.["x-speakeasy-unknown-values"] !==
    officialReasoningSummary?.["x-speakeasy-unknown-values"]
  ) {
    failures.push("Chat request reasoning.summary unknown-values extension mismatch");
  }

  const officialResponseFormat = officialRequest?.properties?.response_format;
  const localResponseFormat = localRequest?.properties?.response_format;
  const officialResponseFormatSchemas =
    officialResponseFormat?.oneOf
      ?.map((schema) => resolveSchema(officialDocument, schema))
      .filter((schema): schema is JsonSchema => Boolean(schema)) ?? [];
  const localResponseFormatSchemas =
    localResponseFormat?.oneOf
      ?.map((schema) => resolveSchema(localDocument, schema))
      .filter((schema): schema is JsonSchema => Boolean(schema)) ?? [];

  assertSameStringList(
    "Chat request response_format discriminator ids",
    Object.keys(officialResponseFormat?.discriminator?.mapping ?? {}),
    Object.keys(localResponseFormat?.discriminator?.mapping ?? {}),
  );
  assertSameStringList(
    "Chat request response_format schema refs",
    officialResponseFormat?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
    localResponseFormat?.oneOf
      ?.map((schema) => schema.$ref)
      .filter((value): value is string => typeof value === "string") ?? [],
  );

  assertSameStringList(
    "Chat request response_format variants",
    responseFormatVariantTypes(officialResponseFormatSchemas),
    responseFormatVariantTypes(localResponseFormatSchemas),
  );

  const officialJsonSchemaFormat = responseFormatVariantSchema(
    officialResponseFormatSchemas,
    "json_schema",
  );
  const localJsonSchemaFormat = responseFormatVariantSchema(
    localResponseFormatSchemas,
    "json_schema",
  );

  assertSameStringList(
    "Chat request response_format json_schema required fields",
    officialJsonSchemaFormat?.required ?? [],
    localJsonSchemaFormat?.required ?? [],
  );

  const officialJsonSchemaConfig = resolveSchema(
    officialDocument,
    officialJsonSchemaFormat?.properties?.json_schema,
  );
  const localJsonSchemaConfig = resolveSchema(
    localDocument,
    localJsonSchemaFormat?.properties?.json_schema,
  );
  assertSameStringList(
    "Chat request response_format.json_schema required fields",
    officialJsonSchemaConfig?.required ?? [],
    localJsonSchemaConfig?.required ?? [],
  );
  if (
    localJsonSchemaConfig?.properties?.name?.maxLength !==
    officialJsonSchemaConfig?.properties?.name?.maxLength
  ) {
    failures.push("Chat request response_format.json_schema.name maxLength mismatch");
  }
  if (
    localJsonSchemaConfig?.properties?.strict?.nullable !==
    officialJsonSchemaConfig?.properties?.strict?.nullable
  ) {
    failures.push("Chat request response_format.json_schema.strict nullable mismatch");
  }

  const officialCacheControl = resolveSchema(
    officialDocument,
    officialRequest?.properties?.cache_control,
  );
  const localCacheControl = resolveSchema(
    localDocument,
    localRequest?.properties?.cache_control,
  );
  assertSameStringList(
    "Chat request cache_control required fields",
    officialCacheControl?.required ?? [],
    localCacheControl?.required ?? [],
  );
  assertSameStringList(
    "Chat request cache_control.type enum",
    officialCacheControl?.properties?.type?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
    localCacheControl?.properties?.type?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
  );
  const officialCacheControlTtl = resolveSchema(
    officialDocument,
    officialCacheControl?.properties?.ttl,
  );
  const localCacheControlTtl = localCacheControl?.properties?.ttl;
  const resolvedLocalCacheControlTtl = resolveSchema(
    localDocument,
    localCacheControlTtl,
  );
  assertSameStringList(
    "Chat request cache_control.ttl enum",
    officialCacheControlTtl?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
    resolvedLocalCacheControlTtl?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
  );
  if (
    resolvedLocalCacheControlTtl?.["x-speakeasy-unknown-values"] !==
    officialCacheControlTtl?.["x-speakeasy-unknown-values"]
  ) {
    failures.push("Chat request cache_control.ttl unknown-values extension mismatch");
  }

  const officialRoute = resolveSchema(
    officialDocument,
    officialRequest?.properties?.route,
  );
  const localRoute = resolveSchema(localDocument, localRequest?.properties?.route);
  assertSameStringList(
    "Chat request route enum",
    officialRoute?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
    localRoute?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
  );
  for (const field of [
    "deprecated",
    "nullable",
    "x-speakeasy-deprecation-message",
    "x-speakeasy-unknown-values",
  ] as const) {
    if (localRoute?.[field] !== officialRoute?.[field]) {
      failures.push(`Chat request route ${field} mismatch`);
    }
  }

  const officialStreamOptions = resolveSchema(
    officialDocument,
    officialRequest?.properties?.stream_options,
  );
  const localStreamOptions = resolveSchema(
    localDocument,
    localRequest?.properties?.stream_options,
  );
  if (localStreamOptions?.nullable !== officialStreamOptions?.nullable) {
    failures.push(
      `Chat request stream_options nullable mismatch: expected ${String(
        officialStreamOptions?.nullable,
      )}, got ${String(localStreamOptions?.nullable)}`,
    );
  }
  if (
    localStreamOptions?.properties?.include_usage?.deprecated !==
    officialStreamOptions?.properties?.include_usage?.deprecated
  ) {
    failures.push(
      "Chat request stream_options.include_usage deprecated flag mismatch",
    );
  }

  const officialTrace = resolveSchema(
    officialDocument,
    officialRequest?.properties?.trace,
  );
  const localTrace = resolveSchema(localDocument, localRequest?.properties?.trace);
  assertSameStringList(
    "Chat request trace known fields",
    Object.keys(officialTrace?.properties ?? {}),
    Object.keys(localTrace?.properties ?? {}),
  );

  const officialDebug = resolveSchema(
    officialDocument,
    officialRequest?.properties?.debug,
  );
  const localDebug = resolveSchema(localDocument, localRequest?.properties?.debug);
  assertSchemaHasFields(
    "Chat request debug schema",
    localDebug,
    Object.keys(officialDebug?.properties ?? {}),
  );

  const officialStopConditions = resolveSchema(
    officialDocument,
    resolveSchema(
      officialDocument,
      officialRequest?.properties?.stop_server_tools_when,
    )?.items,
  );
  const localStopConditions =
    resolveSchema(
      localDocument,
      resolveSchema(
        localDocument,
        localRequest?.properties?.stop_server_tools_when,
      )?.items,
    );
  assertSameStringList(
    "Chat request stop_server_tools_when condition types",
    readStopServerConditionTypes(officialStopConditions),
    readStopServerConditionTypes(localStopConditions),
  );

  const localToolTypes =
    localRequest?.properties?.tools?.items?.anyOf?.[1]?.properties?.type?.enum
      ?.filter((value): value is string => typeof value === "string") ?? [];
  if (!localRequest?.properties?.tools?.items?.anyOf) {
    failures.push("Chat request tools schema must use official anyOf variants");
  }
  const localToolParametersAdditionalProperties =
    localRequest?.properties?.tools?.items?.anyOf?.[0]?.properties?.function
      ?.properties?.parameters?.additionalProperties;
  if (
    typeof localToolParametersAdditionalProperties !== "object" ||
    localToolParametersAdditionalProperties.nullable !== true
  ) {
    failures.push(
      "Chat request function tool parameters additionalProperties nullable mismatch",
    );
  }
  if (
    localRequest?.properties?.tools?.items?.anyOf?.[0]?.properties?.function
      ?.properties?.strict?.nullable !== true
  ) {
    failures.push("Chat request function tool strict nullable mismatch");
  }
  if (
    localRequest?.properties?.tools?.items?.anyOf?.[1]?.properties?.type?.[
      "x-speakeasy-unknown-values"
    ] !== "allow"
  ) {
    failures.push("Chat request server tool type unknown-values extension mismatch");
  }
  for (const toolType of [
    "openrouter:datetime",
    "openrouter:experimental__search_models",
    "openrouter:image_generation",
    "openrouter:web_fetch",
    "openrouter:web_search",
    "web_search",
    "web_search_2025_08_26",
    "web_search_preview",
    "web_search_preview_2025_03_11",
  ]) {
    if (!localToolTypes.includes(toolType)) {
      failures.push(`Chat request tools schema is missing ${toolType}`);
    }
  }

  const officialToolChoice = readToolChoiceShape(
    officialDocument,
    officialRequest?.properties?.tool_choice,
  );
  const localToolChoice = readToolChoiceShape(
    localDocument,
    localRequest?.properties?.tool_choice,
  );
  assertSameStringList(
    "Chat request tool_choice string values",
    officialToolChoice.stringValues,
    localToolChoice.stringValues,
  );
  assertSameStringList(
    "Chat request tool_choice object shapes",
    officialToolChoice.objectShapes,
    localToolChoice.objectShapes,
  );
}

function readStopServerConditionTypes(schema: JsonSchema | undefined) {
  return (schema?.oneOf ?? [])
    .map((item) => {
      const resolved = resolveSchema(
        item.$ref ? officialDocument : localDocument,
        item,
      );
      const enumValues = resolved?.properties?.type?.enum ?? [];
      return enumValues.find((value): value is string => typeof value === "string");
    })
    .filter((value): value is string => typeof value === "string");
}

function readToolChoiceShape(
  document: OpenApiDocument,
  schema: JsonSchema | undefined,
) {
  const resolved = resolveSchema(document, schema);
  const variants = resolved?.anyOf ?? resolved?.oneOf ?? [];
  const stringValues: Array<string> = [];
  const objectShapes: Array<string> = [];

  for (const variant of variants) {
    const resolvedVariant = resolveSchema(document, variant);
    const enumValues =
      resolvedVariant?.enum?.filter(
        (value): value is string => typeof value === "string",
      ) ?? [];

    if (resolvedVariant?.type === "string") {
      stringValues.push(...enumValues);
      continue;
    }

    const typeEnum =
      resolvedVariant?.properties?.type?.enum?.filter(
        (value): value is string => typeof value === "string",
      ) ?? [];

    if (typeEnum.includes("function")) {
      objectShapes.push("function");
      continue;
    }

    if (typeEnum.length === 0 || typeEnum.some((value) => value.includes(":"))) {
      objectShapes.push("server_tool");
      continue;
    }

    objectShapes.push(...typeEnum);
  }

  return { objectShapes, stringValues };
}

function assertProviderPreferencesFields() {
  const localRequest = resolveSchema(
    localDocument,
    localDocument.components?.schemas?.ChatCompletionRequest,
  );
  const officialProviderPreferences = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.ProviderPreferences,
  );
  const localProvider = resolveSchema(
    localDocument,
    localRequest?.properties?.provider,
  );

  assertSameStringList(
    "Chat provider preferences fields",
    Object.keys(officialProviderPreferences?.properties ?? {}),
    Object.keys(localProvider?.properties ?? {}),
  );

  if (localProvider?.additionalProperties !== false) {
    failures.push(
      "Chat provider preferences schema must stay closed like OpenRouter ProviderPreferences",
    );
  }

  for (const field of ["allow_fallbacks", "data_collection", "zdr"]) {
    if (!localProvider?.properties?.[field]) {
      failures.push(`Chat provider preferences schema is missing ${field}`);
    }
  }

  if (
    localProvider?.properties?.data_collection?.["x-speakeasy-unknown-values"] !==
    officialProviderPreferences?.properties?.data_collection?.[
      "x-speakeasy-unknown-values"
    ]
  ) {
    failures.push(
      "Chat provider preferences data_collection unknown-values extension mismatch",
    );
  }

  const officialProviderSort = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.ProviderSort,
  );
  const officialProviderSortConfig = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.ProviderSortConfig,
  );
  const localProviderSortString = resolveSchema(
    localDocument,
    localProvider?.properties?.sort?.anyOf?.[0],
  );
  const localProviderSortConfig = resolveSchema(
    localDocument,
    localProvider?.properties?.sort?.anyOf?.[1],
  );
  if (
    localProviderSortString?.["x-speakeasy-unknown-values"] !==
    officialProviderSort?.["x-speakeasy-unknown-values"]
  ) {
    failures.push("Chat provider sort unknown-values extension mismatch");
  }
  for (const field of ["by", "partition"] as const) {
    if (
      localProviderSortConfig?.properties?.[field]?.[
        "x-speakeasy-unknown-values"
      ] !==
      officialProviderSortConfig?.properties?.[field]?.[
        "x-speakeasy-unknown-values"
      ]
    ) {
      failures.push(
        `Chat provider sort.${field} unknown-values extension mismatch`,
      );
    }
  }

  const officialQuantization = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.Quantization,
  );
  const officialProviderName = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.ProviderName,
  );
  const localProviderName = resolveSchema(
    localDocument,
    localDocument.components?.schemas?.ProviderName,
  );
  assertSameStringList(
    "Chat provider name enum",
    officialProviderName?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
    localProviderName?.enum?.filter(
      (value): value is string => typeof value === "string",
    ) ?? [],
  );
  if (
    localProviderName?.["x-speakeasy-unknown-values"] !==
    officialProviderName?.["x-speakeasy-unknown-values"]
  ) {
    failures.push("Chat provider name unknown-values extension mismatch");
  }

  if (
    resolveSchema(localDocument, localProvider?.properties?.quantizations?.items)?.[
      "x-speakeasy-unknown-values"
    ] !== officialQuantization?.["x-speakeasy-unknown-values"]
  ) {
    failures.push(
      "Chat provider quantizations unknown-values extension mismatch",
    );
  }
}

function assertChatUsageFields() {
  const localUsage = resolveSchema(
    localDocument,
    localDocument.components?.schemas?.ChatCompletionResponse,
  )?.properties?.usage;
  const officialChatUsage = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.ChatUsage,
  );

  assertSameStringList(
    "Chat completion usage required fields",
    officialChatUsage?.required ?? [],
    localUsage?.required ?? [],
  );
  assertSchemaHasFields(
    "Chat completion usage schema",
    localUsage,
    Object.keys(officialChatUsage?.properties ?? {}),
  );

  const localCostDetails = localUsage?.properties?.cost_details;
  const officialCostDetails = resolveSchema(
    officialDocument,
    officialDocument.components?.schemas?.CostDetails,
  );
  assertSameStringList(
    "Chat completion usage cost_details required fields",
    officialCostDetails?.required ?? [],
    localCostDetails?.required ?? [],
  );
  assertSchemaHasFields(
    "Chat completion usage cost_details schema",
    localCostDetails,
    Object.keys(officialCostDetails?.properties ?? {}),
  );

  assertSchemaHasFields(
    "Chat completion usage prompt_tokens_details schema",
    localUsage?.properties?.prompt_tokens_details,
    ["audio_tokens", "cache_write_tokens", "cached_tokens", "video_tokens"],
  );
  assertSchemaHasFields(
    "Chat completion usage completion_tokens_details schema",
    localUsage?.properties?.completion_tokens_details,
    [
      "accepted_prediction_tokens",
      "audio_tokens",
      "reasoning_tokens",
      "rejected_prediction_tokens",
    ],
  );
}

function assertReasoningDetailContracts() {
  for (const componentName of [
    "ReasoningDetailEncrypted",
    "ReasoningDetailSummary",
    "ReasoningDetailText",
  ] as const) {
    const officialSchema = officialDocument.components?.schemas?.[componentName];
    const localSchema = localDocument.components?.schemas?.[componentName];

    assertSameJson(
      `${componentName} structure`,
      schemaStructuralSummary(officialSchema),
      schemaStructuralSummary(localSchema),
    );
  }
}

function assertSharedComponentRequiredEnumContracts() {
  for (const componentName of Object.keys(
    officialDocument.components?.schemas ?? {},
  )) {
    const localSchema = localDocument.components?.schemas?.[componentName];

    if (!localSchema) continue;

    const officialSchema =
      officialDocument.components?.schemas?.[componentName];

    assertSameStringList(
      `${componentName} required fields`,
      resolveSchema(officialDocument, officialSchema)?.required ?? [],
      resolveSchema(localDocument, localSchema)?.required ?? [],
    );
    assertSameStringList(
      `${componentName} enum values`,
      enumStrings(resolveSchema(officialDocument, officialSchema)?.enum),
      enumStrings(resolveSchema(localDocument, localSchema)?.enum),
    );

    for (const propertyName of Object.keys(
      resolveSchema(officialDocument, officialSchema)?.properties ?? {},
    )) {
      const officialProperty = resolveSchema(
        officialDocument,
        resolveSchema(officialDocument, officialSchema)?.properties?.[
          propertyName
        ],
      );
      const localProperty = resolveSchema(
        localDocument,
        resolveSchema(localDocument, localSchema)?.properties?.[propertyName],
      );

      assertSameStringList(
        `${componentName}.${propertyName} required fields`,
        officialProperty?.required ?? [],
        localProperty?.required ?? [],
      );
      assertSameStringList(
        `${componentName}.${propertyName} enum values`,
        enumStrings(officialProperty?.enum),
        enumStrings(localProperty?.enum),
      );
    }
  }
}

function enumStrings(values: Array<unknown> | undefined) {
  return values?.map((value) => String(value)) ?? [];
}

function assertInferenceMediaTypeContracts() {
  for (const [path, method] of [
    ["/chat/completions", "post"],
    ["/embeddings", "post"],
    ["/messages", "post"],
    ["/rerank", "post"],
    ["/responses", "post"],
  ] as const) {
    assertSuccessMediaTypes(path, method);
  }
}

function assertInferenceHeaderContracts() {
  for (const [path, method] of [
    ["/chat/completions", "post"],
    ["/messages", "post"],
    ["/responses", "post"],
  ] as const) {
    assertOperationParameters(path, method);
  }
}

function assertInferenceRequestRequiredContracts() {
  for (const [path, method] of [
    ["/chat/completions", "post"],
    ["/embeddings", "post"],
    ["/messages", "post"],
    ["/responses", "post"],
  ] as const) {
    assertJsonRequestRequiredFields(path, method);
  }
  assertSchemaProperties("/embeddings", "post", [
    "dimensions",
    "encoding_format",
    "input",
    "input_type",
    "model",
    "provider",
    "user",
  ]);
  assertSchemaProperties("/messages", "post", [
    "context_management",
    "output_config",
    "plugins",
    "speed",
    "stop_server_tools_when",
    "tool_choice",
    "tools",
  ]);
  assertSchemaProperties("/responses", "post", [
    "background",
    "cache_control",
    "frequency_penalty",
    "image_config",
    "include",
    "max_tool_calls",
    "modalities",
    "models",
    "parallel_tool_calls",
    "plugins",
    "presence_penalty",
    "prompt",
    "prompt_cache_key",
    "provider",
    "route",
    "safety_identifier",
    "service_tier",
    "session_id",
    "stop_server_tools_when",
    "store",
    "temperature",
    "tool_choice",
    "top_k",
    "top_logprobs",
    "top_p",
    "trace",
  ]);
}

function assertAudioVideoCoreContracts() {
  assertJsonRequestRequiredFields("/audio/speech", "post");
  assertSuccessMediaTypes("/audio/speech", "post");

  assertJsonRequestRequiredFields("/audio/transcriptions", "post");
  assertSuccessMediaTypes("/audio/transcriptions", "post");

  assertJsonRequestRequiredFields("/videos", "post");
  assertSuccessMediaTypes("/videos", "post");
  assertSchemaProperties("/videos", "post", [
    "aspect_ratio",
    "callback_url",
    "duration",
    "frame_images",
    "generate_audio",
    "input_references",
    "model",
    "prompt",
    "provider",
    "resolution",
    "seed",
    "size",
  ]);

  assertSuccessMediaTypes("/videos/models", "get");
  const videoModelsResponse = responseSchema("/videos/models");
  const officialVideoModelsResponse = resolveSchema(
    officialDocument,
    responseSchema("/videos/models", officialDocument),
  );
  const localVideoModel = videoModelsResponse?.properties?.data?.items;
  const officialVideoModel = resolveSchema(
    officialDocument,
    officialVideoModelsResponse?.properties?.data?.items,
  );

  if (!videoModelsResponse?.properties?.data) {
    failures.push("/videos/models response schema must expose data");
  }
  if (videoModelsResponse?.properties?.object) {
    failures.push(
      "/videos/models must use the official data-only response envelope",
    );
  }
  assertSameStringList(
    "/videos/models VideoModel required fields",
    officialVideoModel?.required ?? [],
    localVideoModel?.required ?? [],
  );
  assertSchemaHasFields(
    "/videos/models VideoModel schema",
    localVideoModel,
    Object.keys(officialVideoModel?.properties ?? {}),
  );

  assertSuccessMediaTypes("/videos/{jobId}/content", "get");
  assertParameterSchema("/videos/{jobId}/content", "get", "index", {
    minimum: 0,
    nullable: true,
    type: "integer",
  });
}

function assertManagementParameterContracts() {
  for (const [path, method] of [
    ["/byok", "get"],
    ["/byok/{id}", "delete"],
    ["/byok/{id}", "get"],
    ["/byok/{id}", "patch"],
    ["/guardrails", "get"],
    ["/guardrails/{id}", "delete"],
    ["/guardrails/{id}", "get"],
    ["/guardrails/{id}", "patch"],
    ["/guardrails/assignments/keys", "get"],
    ["/guardrails/assignments/members", "get"],
    ["/guardrails/{id}/assignments/keys", "get"],
    ["/guardrails/{id}/assignments/keys", "post"],
    ["/guardrails/{id}/assignments/keys/remove", "post"],
    ["/guardrails/{id}/assignments/members", "get"],
    ["/guardrails/{id}/assignments/members", "post"],
    ["/guardrails/{id}/assignments/members/remove", "post"],
    ["/observability/destinations", "get"],
    ["/observability/destinations/{id}", "delete"],
    ["/observability/destinations/{id}", "get"],
    ["/observability/destinations/{id}", "patch"],
    ["/organization/members", "get"],
    ["/workspaces", "get"],
  ] as const) {
    assertOperationParameters(path, method);
  }
}

function assertManagementRequestRequiredContracts() {
  assertJsonRequestRequiredFields("/observability/destinations", "post");
}

function assertOperationParameters(path: string, method: string) {
  assertSameJson(
    `${method.toUpperCase()} ${path} parameters`,
    parameterSummary(operation(officialDocument, path, method)?.parameters ?? []),
    parameterSummary(operation(localDocument, path, method)?.parameters ?? []),
  );
}

function parameterSummary(parameters: Array<OpenApiParameter>) {
  return parameters
    .map((parameter) => ({
      in: parameter.in,
      name: parameter.name,
      required: parameter.required,
      schema: schemaStructuralSummary(parameter.schema),
    }))
    .sort((left, right) =>
      `${left.in}:${left.name}`.localeCompare(`${right.in}:${right.name}`),
    );
}

function assertJsonRequestRequiredFields(path: string, method: string) {
  const official = resolveSchema(
    officialDocument,
    jsonRequestSchema(officialDocument, path, method),
  );
  const local = resolveSchema(
    localDocument,
    jsonRequestSchema(localDocument, path, method),
  );

  assertSameStringList(
    `${method.toUpperCase()} ${path} request required fields`,
    official?.required ?? [],
    local?.required ?? [],
  );
}

function assertJsonRequestShapeContracts() {
  for (const [path, officialPathItem] of Object.entries(
    officialDocument.paths as Record<string, OpenApiPathItem>,
  )) {
    for (const method of extractMethods(officialPathItem)) {
      const official = resolveSchema(
        officialDocument,
        jsonRequestSchema(officialDocument, path, method),
      );

      if (!official) {
        continue;
      }

      const local = resolveSchema(
        localDocument,
        jsonRequestSchema(localDocument, path, method),
      );

      // Top-level request property drift changes generated SDK method
      // arguments. Runtime can accept aliases internally, but public
      // OpenRouter-compatible paths must expose the upstream shape exactly.
      assertSameStringList(
        `${method.toUpperCase()} ${path} request properties`,
        Object.keys(official.properties ?? {}),
        Object.keys(local?.properties ?? {}),
      );
      assertSameStringList(
        `${method.toUpperCase()} ${path} request required fields`,
        official.required ?? [],
        local?.required ?? [],
      );
    }
  }
}

function assertJsonResponseRequiredContracts() {
  for (const [path, officialPathItem] of Object.entries(
    officialDocument.paths as Record<string, OpenApiPathItem>,
  )) {
    for (const method of extractMethods(officialPathItem)) {
      assertJsonResponseRequiredFields(path, method);
    }
  }
}

function assertResponseStatusContracts() {
  for (const [path, officialPathItem] of Object.entries(
    officialDocument.paths as Record<string, OpenApiPathItem>,
  )) {
    for (const method of extractMethods(officialPathItem)) {
      assertSameStringList(
        `${method.toUpperCase()} ${path} response statuses`,
        Object.keys(operation(officialDocument, path, method)?.responses ?? {}),
        Object.keys(operation(localDocument, path, method)?.responses ?? {}),
      );
    }
  }
}

function assertResponseContentTypeContracts() {
  for (const [path, officialPathItem] of Object.entries(
    officialDocument.paths as Record<string, OpenApiPathItem>,
  )) {
    for (const method of extractMethods(officialPathItem)) {
      const officialResponses =
        operation(officialDocument, path, method)?.responses ?? {};
      const localResponses = operation(localDocument, path, method)?.responses ?? {};

      for (const status of Object.keys(officialResponses)) {
        assertSameStringList(
          `${method.toUpperCase()} ${path} ${status} response content types`,
          Object.keys(officialResponses[status]?.content ?? {}),
          Object.keys(localResponses[status]?.content ?? {}),
        );
      }
    }
  }
}

function assertOperationMetadataContracts() {
  for (const [path, officialPathItem] of Object.entries(
    officialDocument.paths as Record<string, OpenApiPathItem>,
  )) {
    for (const method of extractMethods(officialPathItem)) {
      const officialOperation = operation(officialDocument, path, method);
      const localOperation = operation(localDocument, path, method);

      assertSameJson(
        `${method.toUpperCase()} ${path} tags`,
        officialOperation?.tags ?? null,
        localOperation?.tags ?? null,
      );
      assertSameJson(
        `${method.toUpperCase()} ${path} summary`,
        officialOperation?.summary ?? null,
        localOperation?.summary ?? null,
      );
      assertSameJson(
        `${method.toUpperCase()} ${path} security`,
        officialOperation?.security ?? null,
        localOperation?.security ?? null,
      );
      assertSameJson(
        `${method.toUpperCase()} ${path} request body content types`,
        Object.keys(officialOperation?.requestBody?.content ?? {}).sort(),
        Object.keys(localOperation?.requestBody?.content ?? {}).sort(),
      );
      assertSameJson(
        `${method.toUpperCase()} ${path} request body required flag`,
        officialOperation?.requestBody?.required ?? null,
        localOperation?.requestBody?.required ?? null,
      );
    }
  }
}

function assertSecuritySchemeContracts() {
  for (const [name, officialScheme] of Object.entries(
    officialDocument.components?.securitySchemes ?? {},
  )) {
    assertSameJson(
      `Security scheme ${name}`,
      officialScheme,
      localDocument.components?.securitySchemes?.[name],
    );
  }
}

function assertJsonResponseRequiredFields(path: string, method: string) {
  const official = resolveSchema(
    officialDocument,
    successJsonResponseSchema(officialDocument, path, method),
  );

  if (!official) {
    return;
  }

  const local = resolveSchema(
    localDocument,
    successJsonResponseSchema(localDocument, path, method),
  );

  // Required-field drift breaks generated clients even when field names still
  // exist. We compare the envelope and the common `data` payload separately so
  // small contract changes are reported with actionable labels.
  assertSameStringList(
    `${method.toUpperCase()} ${path} response required fields`,
    official.required ?? [],
    local?.required ?? [],
  );
  assertSameStringListWithAllowedLocalExtensions(
    `${method.toUpperCase()} ${path} response data required fields`,
    responseDataRequiredFields(officialDocument, official),
    responseDataRequiredFields(localDocument, local),
    LOCAL_RESPONSE_DATA_REQUIRED_FIELD_EXTENSIONS[
      `${method.toUpperCase()} ${path}`
    ] ?? [],
  );
}

function responseDataRequiredFields(
  document: OpenApiDocument,
  schema: JsonSchema | undefined,
) {
  const data = schema?.properties?.data;
  const resolvedData = resolveSchema(document, data);

  if (resolvedData?.required) {
    return resolvedData.required;
  }

  const item = resolvedData?.items
    ? resolveSchema(document, resolvedData.items)
    : undefined;

  return item?.required ?? [];
}

function assertSchemaProperties(
  path: string,
  method: string,
  expectedFields: Array<string>,
) {
  const local = resolveSchema(
    localDocument,
    jsonRequestSchema(localDocument, path, method),
  );
  const localProperties = local?.properties ?? {};

  for (const field of expectedFields) {
    if (!localProperties[field]) {
      failures.push(
        `${method.toUpperCase()} ${path} schema is missing ${field}`,
      );
    }
  }
}

function assertJsonResponseFields(
  path: string,
  method: string,
  expectedFields: Array<string>,
) {
  const local = resolveSchema(
    localDocument,
    jsonResponseSchema(localDocument, path, method),
  );
  const localProperties = local?.properties ?? {};

  for (const field of expectedFields) {
    if (!localProperties[field]) {
      failures.push(
        `${method.toUpperCase()} ${path} response schema is missing ${field}`,
      );
    }
  }
}

function assertSuccessMediaTypes(path: string, method: string) {
  const officialMediaTypes = successMediaTypes(officialDocument, path, method);
  const localMediaTypes = successMediaTypes(localDocument, path, method);

  assertSameStringList(
    `${method.toUpperCase()} ${path} success media types`,
    officialMediaTypes,
    localMediaTypes,
  );
}

function jsonResponseSchema(
  document: OpenApiDocument,
  path: string,
  method: string,
) {
  return (operation(document, path, method)?.responses?.["200"] as JsonSchema)
    ?.content?.["application/json"]?.schema;
}

function successJsonResponseSchema(
  document: OpenApiDocument,
  path: string,
  method: string,
) {
  const responses = operation(document, path, method)?.responses ?? {};
  const successStatus = Object.keys(responses)
    .filter((status) => status.startsWith("2"))
    .sort()[0];

  if (!successStatus) {
    return undefined;
  }

  return responses[successStatus]?.content?.["application/json"]?.schema;
}

function assertParameterSchema(
  path: string,
  method: string,
  name: string,
  expected: { minimum?: number; nullable?: boolean; type: string },
) {
  const parameter = (
    operation(localDocument, path, method)?.parameters ?? []
  ).find((candidate) => candidate.name === name);

  if (!parameter) {
    failures.push(
      `${method.toUpperCase()} ${path} parameter ${name} is missing`,
    );
    return;
  }

  if (parameter.schema?.type !== expected.type) {
    failures.push(
      `${method.toUpperCase()} ${path} parameter ${name} type mismatch: expected ${expected.type}, got ${String(
        parameter.schema?.type,
      )}`,
    );
  }
  if (
    expected.minimum !== undefined &&
    parameter.schema?.minimum !== expected.minimum
  ) {
    failures.push(
      `${method.toUpperCase()} ${path} parameter ${name} minimum mismatch: expected ${expected.minimum}, got ${String(
        parameter.schema?.minimum,
      )}`,
    );
  }
  if (
    expected.nullable !== undefined &&
    parameter.schema?.nullable !== expected.nullable
  ) {
    failures.push(
      `${method.toUpperCase()} ${path} parameter ${name} nullable mismatch: expected ${expected.nullable}, got ${String(
        parameter.schema?.nullable,
      )}`,
    );
  }
}

function assertSameStringList(
  label: string,
  expected: Array<string>,
  actual: Array<string>,
) {
  const normalizedExpected = [...expected].sort();
  const normalizedActual = [...actual].sort();

  if (normalizedExpected.join("\0") !== normalizedActual.join("\0")) {
    failures.push(
      `${label} mismatch: expected [${normalizedExpected.join(", ")}], got [${normalizedActual.join(
        ", ",
      )}]`,
    );
  }
}

function assertSameStringListWithAllowedLocalExtensions(
  label: string,
  expected: Array<string>,
  actual: Array<string>,
  allowedLocalExtensions: Array<string>,
) {
  const normalizedExpected = [...expected].sort();
  const normalizedActual = [...actual].sort();
  const normalizedAllowed = new Set(allowedLocalExtensions);
  const missing = normalizedExpected.filter((field) => !normalizedActual.includes(field));
  const unexpected = normalizedActual.filter(
    (field) => !normalizedExpected.includes(field) && !normalizedAllowed.has(field),
  );

  if (missing.length > 0 || unexpected.length > 0) {
    failures.push(
      `${label} mismatch: expected [${normalizedExpected.join(", ")}] plus allowed local extensions [${[...normalizedAllowed].sort().join(", ")}], got [${normalizedActual.join(
        ", ",
      )}]`,
    );
  }
}

function assertSameSchemaScalars(
  label: string,
  expected: JsonSchema | undefined,
  actual: JsonSchema | undefined,
) {
  for (const field of ["format", "nullable", "type"] as const) {
    if (JSON.stringify(actual?.[field]) !== JSON.stringify(expected?.[field])) {
      failures.push(
        `${label} ${field} mismatch: expected ${JSON.stringify(
          expected?.[field],
        )}, got ${JSON.stringify(actual?.[field])}`,
      );
    }
  }

  if (
    typeof expected?.additionalProperties === "object" ||
    typeof actual?.additionalProperties === "object"
  ) {
    assertSameSchemaScalars(
      `${label}.additionalProperties`,
      typeof expected?.additionalProperties === "object"
        ? expected.additionalProperties
        : undefined,
      typeof actual?.additionalProperties === "object"
        ? actual.additionalProperties
        : undefined,
    );
  }
}

function assertSameJson(label: string, expected: unknown, actual: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${label} mismatch: expected ${JSON.stringify(
        expected,
      )}, got ${JSON.stringify(actual)}`,
    );
  }
}

function assertChatRequestReferencedComponents(
  officialRequest: JsonSchema | undefined,
  localRequest: JsonSchema | undefined,
) {
  // OpenRouter models several complex request fields as shared components. This
  // structural check keeps local public schemas aligned without forcing us to
  // copy descriptions or examples that do not affect client generation.
  const officialRefs = referencedComponentNamesFromProperties(officialRequest);
  const localRefs = referencedComponentNamesFromProperties(localRequest);

  assertSameStringList(
    "Chat request referenced component names",
    officialRefs,
    localRefs,
  );

  for (const componentName of officialRefs) {
    const officialSchema = officialDocument.components?.schemas?.[componentName];
    const localSchema = localDocument.components?.schemas?.[componentName];

    assertSameJson(
      `Chat request component ${componentName} structure`,
      schemaStructuralSummary(officialSchema),
      schemaStructuralSummary(localSchema),
    );
  }
}

function referencedComponentNamesFromProperties(schema: JsonSchema | undefined) {
  return [
    ...new Set(
      Object.values(schema?.properties ?? {})
        .map((property) => property.$ref?.replace("#/components/schemas/", ""))
        .filter((value): value is string => Boolean(value)),
    ),
  ].sort();
}

function schemaStructuralSummary(schema: JsonSchema | undefined) {
  return {
    additionalProperties: schema?.additionalProperties,
    allOf: schema?.allOf?.map((variant) => variant.$ref ?? variant.type),
    anyOf: schema?.anyOf?.map((variant) => variant.$ref ?? variant.type ?? variant.nullable),
    deprecated: schema?.deprecated,
    enum: schema?.enum,
    format: schema?.format,
    items: schema?.items?.$ref ?? schema?.items?.type,
    maxItems: schema?.maxItems,
    maxLength: schema?.maxLength,
    minItems: schema?.minItems,
    minLength: schema?.minLength,
    nullable: schema?.nullable,
    oneOf: schema?.oneOf?.map((variant) => variant.$ref ?? variant.type ?? variant.nullable),
    properties: Object.keys(schema?.properties ?? {}).sort(),
    required: schema?.required,
    type: schema?.type,
    "x-speakeasy-unknown-values": schema?.["x-speakeasy-unknown-values"],
  };
}

function jsonRequestSchema(
  document: OpenApiDocument,
  path: string,
  method: string,
) {
  return operation(document, path, method)?.requestBody?.content?.[
    "application/json"
  ]?.schema;
}

function successMediaTypes(
  document: OpenApiDocument,
  path: string,
  method: string,
) {
  const responses = operation(document, path, method)?.responses ?? {};
  const successStatus = Object.keys(responses)
    .filter((status) => status.startsWith("2"))
    .sort()[0];

  if (!successStatus) {
    return [];
  }

  return Object.keys(responses[successStatus]?.content ?? {}).sort();
}

function operation(document: OpenApiDocument, path: string, method: string) {
  return document.paths[path]?.[method] as OpenApiOperation | undefined;
}

function resolveSchema(
  document: OpenApiDocument,
  schema: JsonSchema | undefined,
): JsonSchema | undefined {
  if (!schema?.$ref) {
    return schema;
  }

  const prefix = "#/components/schemas/";
  if (!schema.$ref.startsWith(prefix)) {
    return schema;
  }

  return (
    document.components?.schemas?.[schema.$ref.slice(prefix.length)] ?? schema
  );
}

function responseFormatVariantTypes(schemas: Array<JsonSchema>) {
  return schemas
    .map((schema) => schema.properties?.type?.enum?.[0])
    .filter((value): value is string => typeof value === "string");
}

function responseFormatVariantSchema(
  schemas: Array<JsonSchema>,
  type: string,
) {
  return schemas.find((schema) => schema.properties?.type?.enum?.[0] === type);
}

function stopVariantTypes(schema: JsonSchema | undefined) {
  return (
    schema?.anyOf
      ?.map((variant) => variant.type ?? (variant.nullable ? "null" : undefined))
      .filter((value): value is string => typeof value === "string") ?? []
  );
}

function endpointItemSchema(schema: JsonSchema | undefined) {
  return schema?.properties?.endpoints?.items;
}

function architectureRequiredFields(schema: JsonSchema | undefined) {
  if (schema?.required) {
    return schema.required;
  }

  return schema?.allOf?.flatMap((item) => item.required ?? []) ?? [];
}

function responseSchema(
  path: string,
  document: OpenApiDocument = localDocument,
): JsonSchema | undefined {
  return operation(document, path, "get")?.responses?.["200"]?.content?.[
    "application/json"
  ]?.schema;
}
