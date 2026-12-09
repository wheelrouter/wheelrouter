import type { OpenApiOperations } from "./openapi.generated.js";

export interface WheelRouterOptions {
  apiKey: string;
  baseURL?: string;
  fetch?: typeof globalThis.fetch;
  defaultHeaders?: HeadersInit;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface Model {
  id: string;
  object: string;
  created?: number;
  owned_by?: string;
  [key: string]: unknown;
}

export type ModelListResponse =
  OpenApiOperations["listModelsOpenAiAlias"]["response"];

export type ModelCountRequest =
  OpenApiOperations["countModelsOpenAiAlias"]["queryParameters"];

export type ModelCountResponse =
  OpenApiOperations["countModelsOpenAiAlias"]["response"];

export type ModelEndpointsRequest =
  OpenApiOperations["listModelEndpointsOpenAiAlias"]["queryParameters"];

export interface ModelEndpointPercentiles {
  p50: number | null;
  p75: number | null;
  p90: number | null;
  p99: number | null;
}

export interface ModelEndpointPricing {
  prompt: string | number;
  completion: string | number;
  [key: string]: unknown;
}

export interface ModelEndpoint {
  name: string;
  model_id: string;
  model_name: string;
  context_length: number;
  pricing: ModelEndpointPricing;
  provider_name: string;
  tag: string;
  quantization: string | null;
  max_completion_tokens: number | null;
  max_prompt_tokens: number | null;
  supported_parameters: string[];
  uptime_last_30m: number | null;
  uptime_last_5m: number | null;
  uptime_last_1d: number | null;
  supports_implicit_caching: boolean;
  latency_last_30m: ModelEndpointPercentiles | null;
  throughput_last_30m: ModelEndpointPercentiles | null;
  sample_count?: number;
  status?: 0 | -1 | -2 | -3 | -5 | -10;
  telemetry_status?: "observed" | "sample_insufficient";
  id?: string;
  provider_id?: string;
  upstream_model?: string;
  modalities?: { input?: string[]; output?: string[]; [key: string]: unknown };
  data_policy?: "standard" | "configurable" | "zero-data-retention";
  regions?: string[];
  byok?: boolean;
  shared_credits?: boolean;
  zero_data_retention?: boolean;
  [key: string]: unknown;
}

export type ModelEndpointsResponse =
  OpenApiOperations["listModelEndpointsOpenAiAlias"]["response"];

export type ZdrEndpointQuantization =
  | "int4"
  | "int8"
  | "fp4"
  | "fp6"
  | "fp8"
  | "fp16"
  | "bf16"
  | "fp32"
  | "unknown"
  | null;

export interface ZdrEndpoint extends ModelEndpoint {
  quantization: ZdrEndpointQuantization;
}

export type ZdrEndpointListResponse =
  OpenApiOperations["listZdrEndpointsOpenAiAlias"]["response"];

export interface Provider {
  slug: string;
  name: string;
  privacy_policy_url: string | null;
  datacenters?: string[];
  headquarters?: string;
  terms_of_service_url?: string | null;
  status_page_url?: string | null;
  [key: string]: unknown;
}

export type ProviderListResponse =
  OpenApiOperations["listProvidersOpenAiAlias"]["response"];

export interface CurrentKeyRateLimit {
  interval?: string;
  note?: string;
  requests?: number;
  [key: string]: unknown;
}

export interface CurrentKeyData {
  label: string;
  creator_user_id: string | null;
  disabled: boolean;
  expires_at?: string | null;
  usage: number | null;
  usage_daily: number | null;
  usage_weekly: number | null;
  usage_monthly: number | null;
  limit: number | null;
  limit_remaining: number | null;
  limit_reset: "daily" | "weekly" | "monthly" | null;
  is_free_tier: boolean;
  is_management_key: boolean;
  is_provisioning_key: boolean;
  include_byok_in_limit: boolean;
  byok_usage: number | null;
  byok_usage_daily: number | null;
  byok_usage_weekly: number | null;
  byok_usage_monthly: number | null;
  rate_limit: CurrentKeyRateLimit;
  [key: string]: unknown;
}

export type CurrentKeyResponse =
  OpenApiOperations["getCurrentKeyOpenAiAlias"]["response"];

export type ManagedKeyListRequest =
  OpenApiOperations["listManagedKeysOpenAiAlias"]["queryParameters"];

export interface ManagedKey {
  hash: string;
  name: string;
  label: string;
  disabled: boolean;
  limit: number | null;
  limit_remaining: number | null;
  limit_reset: "daily" | "weekly" | "monthly" | null;
  status: "active" | "disabled" | "expired";
  include_byok_in_limit: boolean;
  usage: number | null;
  usage_daily: number | null;
  usage_weekly: number | null;
  usage_monthly: number | null;
  byok_usage: number | null;
  byok_usage_daily: number | null;
  byok_usage_weekly: number | null;
  byok_usage_monthly: number | null;
  created_at: string | null;
  updated_at: string | null;
  creator_user_id: string | null;
  workspace_id: string | null;
  expires_at?: string | null;
  limit_micro_usd?: number | null;
  limit_remaining_micro_usd?: number | null;
  limit_exhausted?: boolean;
  io_logging_id?: number | null;
  [key: string]: unknown;
}

export type ManagedKeyListResponse =
  OpenApiOperations["listManagedKeysOpenAiAlias"]["response"];

export type ManagedKeyResponse =
  OpenApiOperations["getManagedKeyOpenAiAlias"]["response"];

export type ManagedKeyCreateRequest =
  OpenApiOperations["createManagedKeyOpenAiAlias"]["requestBody"];

export type ManagedKeyCreateResponse =
  OpenApiOperations["createManagedKeyOpenAiAlias"]["response"];

export type ManagedKeyUpdateRequest =
  OpenApiOperations["updateManagedKeyByPathOpenAiAlias"]["requestBody"];

export type ManagedKeyRevokeResponse =
  OpenApiOperations["revokeManagedKeyOpenAiAlias"]["response"];

export interface CreditsData {
  total_credits: number;
  total_usage: number;
  balance?: number;
  balance_micro_usd?: number;
  total_credits_micro_usd?: number;
  total_usage_micro_usd?: number;
  currency?: "USD";
  is_low_balance?: boolean;
  low_balance_alert?: number;
  low_balance_alert_micro_usd?: number;
  auto_top_up_enabled?: boolean;
  auto_top_up_amount?: number;
  auto_top_up_amount_micro_usd?: number;
  top_up_required_to_threshold?: number;
  top_up_required_to_threshold_micro_usd?: number;
  [key: string]: unknown;
}

export type CreditsResponse =
  OpenApiOperations["getCreditsOpenAiAlias"]["response"];

export type ActivityListRequest =
  OpenApiOperations["listKeyActivityOpenAiAlias"]["queryParameters"];

export interface ActivityItem {
  date: string;
  model: string;
  model_permaslug: string;
  endpoint_id: string;
  provider_name: string;
  usage: number | null;
  byok_usage_inference: number | null;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  reasoning_tokens: number;
  unknown_cost_requests?: number;
  unknown_byok_cost_requests?: number;
  [key: string]: unknown;
}

export type ActivityListResponse =
  OpenApiOperations["listKeyActivityOpenAiAlias"]["response"];

export type GenerationApiType =
  | "completions"
  | "embeddings"
  | "rerank"
  | "tts"
  | "stt"
  | "video"
  | null;

export interface GenerationData {
  id: string;
  upstream_id: string | null;
  total_cost: number | null;
  cache_discount: number | null;
  upstream_inference_cost: number | null;
  created_at: string;
  data_region: string | null;
  model: string;
  app_id: number | null;
  streamed: boolean | null;
  cancelled: boolean | null;
  provider_name: string | null;
  latency: number | null;
  moderation_latency: number | null;
  generation_time: number | null;
  finish_reason: string | null;
  service_tier: string | null;
  tokens_prompt: number | null;
  tokens_completion: number | null;
  native_tokens_prompt: number | null;
  native_tokens_completion: number | null;
  native_tokens_completion_images: number | null;
  native_tokens_reasoning: number | null;
  native_tokens_cached: number | null;
  num_media_prompt: number | null;
  num_input_audio_prompt: number | null;
  num_media_completion: number | null;
  num_search_results: number | null;
  num_fetches: number | null;
  web_search_engine: string | null;
  origin: string | null;
  usage: number | null;
  is_byok: boolean;
  native_finish_reason: string | null;
  external_user: string | null;
  api_type: GenerationApiType;
  preset_id: string | null;
  router: string | null;
  provider_responses: Record<string, unknown>[] | null;
  user_agent: string | null;
  http_referer: string | null;
  api_key_id?: string | null;
  total_cost_micro_usd?: number | null;
  stream_accounting_state?: "pending" | "finalized" | "quarantined" | null;
  request_id?: string | null;
  provider_request_id?: string | null;
  response_cache_source_id?: string | null;
  session_id?: string | null;
  [key: string]: unknown;
}

export type GenerationResponse =
  OpenApiOperations["getGenerationOpenAiAlias"]["response"];

export type ResponseCacheAnalyticsResponse =
  OpenApiOperations["getResponseCacheAnalyticsOpenAiAlias"]["response"];

export type EmbeddingInput = string | string[] | number[] | number[][];

export type EmbeddingRequest =
  OpenApiOperations["createEmbeddingsOpenAiAlias"]["requestBody"];

export interface Embedding {
  object: string;
  index: number;
  embedding: number[] | string;
  [key: string]: unknown;
}

export type EmbeddingResponse =
  OpenApiOperations["createEmbeddingsOpenAiAlias"]["response"];

export type ChatCompletionRole =
  | "system"
  | "developer"
  | "user"
  | "assistant"
  | "tool";

export interface ChatCompletionMessage {
  role: ChatCompletionRole;
  content: string | null;
  name?: string;
  tool_call_id?: string;
  [key: string]: unknown;
}

export type ChatCompletionRequestBase = Omit<
  OpenApiOperations["createChatCompletionOpenAiAlias"]["requestBody"],
  "stream"
>;

export type ChatCompletionRequest = ChatCompletionRequestBase & {
  stream?: false;
};

export type ChatCompletionStreamRequest = ChatCompletionRequestBase & {
  stream: true;
};

export interface ChatCompletionChoice {
  index: number;
  message: ChatCompletionMessage;
  finish_reason: string | null;
  [key: string]: unknown;
}

export interface CompletionUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  [key: string]: unknown;
}

export type TextCompletionRequestBase = Omit<
  OpenApiOperations["createTextCompletionOpenAiAlias"]["requestBody"],
  "stream"
>;

export type TextCompletionRequest = TextCompletionRequestBase & {
  stream?: false;
};

export type TextCompletionStreamRequest = TextCompletionRequestBase & {
  stream: true;
};

export interface TextCompletionChoice {
  finish_reason: string | null;
  index: number;
  logprobs: Record<string, unknown> | null;
  text: string;
  [key: string]: unknown;
}

export type TextCompletionResponse =
  OpenApiOperations["createTextCompletionOpenAiAlias"]["response"];

export type TextCompletionEvent = TextCompletionResponse;

export type ChatCompletionResponse =
  OpenApiOperations["createChatCompletionOpenAiAlias"]["response"];

export interface ChatCompletionChunkChoice {
  index: number;
  delta: Partial<ChatCompletionMessage> & Record<string, unknown>;
  finish_reason: string | null;
  [key: string]: unknown;
}

export interface ChatCompletionEvent {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: ChatCompletionChunkChoice[];
  usage?: CompletionUsage | null;
  [key: string]: unknown;
}

export type ResponseInput = string | Array<Record<string, unknown>>;

export type ResponseRequestBase = Omit<
  OpenApiOperations["createResponsesOpenAiAlias"]["requestBody"],
  "stream"
>;

export type ResponseRequest = ResponseRequestBase & {
  stream?: false;
};

export type ResponseStreamRequest = ResponseRequestBase & {
  stream: true;
};

export type ResponseObject =
  OpenApiOperations["createResponsesOpenAiAlias"]["response"];

export interface ResponseEvent {
  type: string;
  sequence_number?: number;
  [key: string]: unknown;
}
