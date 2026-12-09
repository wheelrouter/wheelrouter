import type {
  ActivityListResponse,
  ChatCompletionEvent,
  ChatCompletionResponse,
  CreditsResponse,
  CurrentKeyResponse,
  EmbeddingResponse,
  GenerationResponse,
  ManagedKeyCreateResponse,
  ManagedKeyListResponse,
  ManagedKeyRevokeResponse,
  ManagedKeyResponse,
  ModelCountResponse,
  ModelEndpointsResponse,
  ModelListResponse,
  ProviderListResponse,
  ResponseCacheAnalyticsResponse,
  ResponseEvent,
  ResponseObject,
  TextCompletionEvent,
  TextCompletionResponse,
  ZdrEndpointListResponse,
} from "./types.js";

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringOrNull(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function isFiniteNumberOrNull(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isIntegerOrNull(value: unknown): value is number | null {
  return value === null || Number.isInteger(value);
}

function isBooleanOrNull(value: unknown): value is boolean | null {
  return value === null || typeof value === "boolean";
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function isOptionalInteger(value: unknown): boolean {
  return value === undefined || Number.isInteger(value);
}

function isLimitReset(
  value: unknown,
): value is "daily" | "weekly" | "monthly" | null {
  return (
    value === null ||
    value === "daily" ||
    value === "weekly" ||
    value === "monthly"
  );
}

function isCurrentKeyRateLimit(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.interval === undefined || typeof value.interval === "string") &&
    (value.note === undefined || typeof value.note === "string") &&
    (value.requests === undefined || Number.isInteger(value.requests))
  );
}

function hasValidOptionalCurrentKeyFields(value: RecordValue): boolean {
  return (
    (value.expires_at === undefined || isStringOrNull(value.expires_at)) &&
    (value.limit_micro_usd === undefined ||
      value.limit_micro_usd === null ||
      Number.isInteger(value.limit_micro_usd)) &&
    (value.limit_remaining_micro_usd === undefined ||
      value.limit_remaining_micro_usd === null ||
      Number.isInteger(value.limit_remaining_micro_usd)) &&
    (value.limit_exhausted === undefined ||
      typeof value.limit_exhausted === "boolean") &&
    (value.is_free_tier === undefined ||
      typeof value.is_free_tier === "boolean") &&
    (value.is_management_key === undefined ||
      typeof value.is_management_key === "boolean") &&
    (value.is_provisioning_key === undefined ||
      typeof value.is_provisioning_key === "boolean")
  );
}

function isCurrentKeyData(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.label === "string" &&
    isStringOrNull(value.creator_user_id) &&
    typeof value.disabled === "boolean" &&
    isFiniteNumberOrNull(value.usage) &&
    isFiniteNumberOrNull(value.usage_daily) &&
    isFiniteNumberOrNull(value.usage_weekly) &&
    isFiniteNumberOrNull(value.usage_monthly) &&
    isFiniteNumberOrNull(value.limit) &&
    isFiniteNumberOrNull(value.limit_remaining) &&
    isLimitReset(value.limit_reset) &&
    typeof value.is_free_tier === "boolean" &&
    typeof value.is_management_key === "boolean" &&
    typeof value.is_provisioning_key === "boolean" &&
    typeof value.include_byok_in_limit === "boolean" &&
    isFiniteNumberOrNull(value.byok_usage) &&
    isFiniteNumberOrNull(value.byok_usage_daily) &&
    isFiniteNumberOrNull(value.byok_usage_weekly) &&
    isFiniteNumberOrNull(value.byok_usage_monthly) &&
    isCurrentKeyRateLimit(value.rate_limit) &&
    hasValidOptionalCurrentKeyFields(value)
  );
}

export function isCurrentKeyResponse(
  value: unknown,
): value is CurrentKeyResponse {
  return (
    isRecord(value) &&
    isCurrentKeyData(value.data) &&
    typeof value.disabled === "boolean" &&
    isStringOrNull(value.expires_at) &&
    isFiniteNumberOrNull(value.limit) &&
    isFiniteNumberOrNull(value.limit_remaining) &&
    isLimitReset(value.limit_reset) &&
    typeof value.include_byok_in_limit === "boolean" &&
    isFiniteNumberOrNull(value.byok_usage) &&
    isFiniteNumberOrNull(value.byok_usage_daily) &&
    isFiniteNumberOrNull(value.byok_usage_weekly) &&
    isFiniteNumberOrNull(value.byok_usage_monthly) &&
    hasValidOptionalCurrentKeyFields(value)
  );
}

function isManagedKeyStatus(value: unknown): boolean {
  return value === "active" || value === "disabled" || value === "expired";
}

function isManagedKey(value: unknown, statusRequired = true): boolean {
  return (
    isRecord(value) &&
    typeof value.hash === "string" &&
    typeof value.name === "string" &&
    typeof value.label === "string" &&
    typeof value.disabled === "boolean" &&
    isFiniteNumberOrNull(value.limit) &&
    isFiniteNumberOrNull(value.limit_remaining) &&
    isLimitReset(value.limit_reset) &&
    (statusRequired
      ? isManagedKeyStatus(value.status)
      : value.status === undefined || isManagedKeyStatus(value.status)) &&
    typeof value.include_byok_in_limit === "boolean" &&
    isFiniteNumberOrNull(value.usage) &&
    isFiniteNumberOrNull(value.usage_daily) &&
    isFiniteNumberOrNull(value.usage_weekly) &&
    isFiniteNumberOrNull(value.usage_monthly) &&
    isFiniteNumberOrNull(value.byok_usage) &&
    isFiniteNumberOrNull(value.byok_usage_daily) &&
    isFiniteNumberOrNull(value.byok_usage_weekly) &&
    isFiniteNumberOrNull(value.byok_usage_monthly) &&
    isStringOrNull(value.created_at) &&
    isStringOrNull(value.updated_at) &&
    isStringOrNull(value.creator_user_id) &&
    isStringOrNull(value.workspace_id) &&
    (value.expires_at === undefined || isStringOrNull(value.expires_at)) &&
    (value.limit_micro_usd === undefined ||
      isIntegerOrNull(value.limit_micro_usd)) &&
    (value.limit_remaining_micro_usd === undefined ||
      isIntegerOrNull(value.limit_remaining_micro_usd)) &&
    (value.limit_exhausted === undefined ||
      typeof value.limit_exhausted === "boolean") &&
    (value.io_logging_id === undefined || isIntegerOrNull(value.io_logging_id))
  );
}

function isManagedKeyStatusFilter(value: unknown): boolean {
  return (
    isManagedKeyStatus(value) || value === "all" || value === "non_disabled"
  );
}

export function isManagedKeyListResponse(
  value: unknown,
): value is ManagedKeyListResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every((item) => isManagedKey(item)) &&
    typeof value.has_more === "boolean" &&
    isPositiveInteger(value.limit) &&
    value.object === "list" &&
    isNonnegativeInteger(value.offset) &&
    isManagedKeyStatusFilter(value.status_filter) &&
    isNonnegativeInteger(value.total)
  );
}

export function isManagedKeyResponse(
  value: unknown,
): value is ManagedKeyResponse {
  return isRecord(value) && isManagedKey(value.data);
}

export function isManagedKeyCreateResponse(
  value: unknown,
): value is ManagedKeyCreateResponse {
  return (
    isRecord(value) &&
    isManagedKey(value.data, false) &&
    typeof value.key === "string"
  );
}

export function isManagedKeyRevokeResponse(
  value: unknown,
): value is ManagedKeyRevokeResponse {
  return isRecord(value) && value.deleted === true;
}

export function isCreditsResponse(value: unknown): value is CreditsResponse {
  if (!isRecord(value) || !isRecord(value.data)) return false;

  const data = value.data;
  return (
    isFiniteNumber(data.total_credits) &&
    isFiniteNumber(data.total_usage) &&
    isOptionalFiniteNumber(data.balance) &&
    isOptionalInteger(data.balance_micro_usd) &&
    isOptionalInteger(data.total_credits_micro_usd) &&
    isOptionalInteger(data.total_usage_micro_usd) &&
    (data.currency === undefined || data.currency === "USD") &&
    (data.is_low_balance === undefined ||
      typeof data.is_low_balance === "boolean") &&
    isOptionalFiniteNumber(data.low_balance_alert) &&
    isOptionalInteger(data.low_balance_alert_micro_usd) &&
    (data.auto_top_up_enabled === undefined ||
      typeof data.auto_top_up_enabled === "boolean") &&
    isOptionalFiniteNumber(data.auto_top_up_amount) &&
    isOptionalInteger(data.auto_top_up_amount_micro_usd) &&
    isOptionalFiniteNumber(data.top_up_required_to_threshold) &&
    isOptionalInteger(data.top_up_required_to_threshold_micro_usd)
  );
}

function isActivityItem(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.date === "string" &&
    typeof value.model === "string" &&
    typeof value.model_permaslug === "string" &&
    typeof value.endpoint_id === "string" &&
    typeof value.provider_name === "string" &&
    isFiniteNumberOrNull(value.usage) &&
    isFiniteNumberOrNull(value.byok_usage_inference) &&
    Number.isInteger(value.requests) &&
    Number.isInteger(value.prompt_tokens) &&
    Number.isInteger(value.completion_tokens) &&
    Number.isInteger(value.reasoning_tokens) &&
    (value.unknown_cost_requests === undefined ||
      isNonnegativeInteger(value.unknown_cost_requests)) &&
    (value.unknown_byok_cost_requests === undefined ||
      isNonnegativeInteger(value.unknown_byok_cost_requests))
  );
}

export function isActivityListResponse(
  value: unknown,
): value is ActivityListResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isActivityItem)
  );
}

function isGenerationApiType(value: unknown): boolean {
  return (
    value === null ||
    value === "completions" ||
    value === "embeddings" ||
    value === "rerank" ||
    value === "tts" ||
    value === "stt" ||
    value === "video"
  );
}

function isProviderResponses(value: unknown): boolean {
  return (
    value === null ||
    (Array.isArray(value) && value.every((response) => isRecord(response)))
  );
}

function hasValidOptionalGenerationFields(value: RecordValue): boolean {
  return (
    (value.api_key_id === undefined || isStringOrNull(value.api_key_id)) &&
    (value.total_cost_micro_usd === undefined ||
      isIntegerOrNull(value.total_cost_micro_usd)) &&
    (value.stream_accounting_state === undefined ||
      value.stream_accounting_state === null ||
      value.stream_accounting_state === "pending" ||
      value.stream_accounting_state === "finalized" ||
      value.stream_accounting_state === "quarantined") &&
    (value.request_id === undefined || isStringOrNull(value.request_id)) &&
    (value.provider_request_id === undefined ||
      isStringOrNull(value.provider_request_id)) &&
    (value.response_cache_source_id === undefined ||
      isStringOrNull(value.response_cache_source_id)) &&
    (value.session_id === undefined || isStringOrNull(value.session_id))
  );
}

function isGenerationData(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isStringOrNull(value.upstream_id) &&
    isFiniteNumberOrNull(value.total_cost) &&
    isFiniteNumberOrNull(value.cache_discount) &&
    isFiniteNumberOrNull(value.upstream_inference_cost) &&
    typeof value.created_at === "string" &&
    isStringOrNull(value.data_region) &&
    typeof value.model === "string" &&
    isIntegerOrNull(value.app_id) &&
    isBooleanOrNull(value.streamed) &&
    isBooleanOrNull(value.cancelled) &&
    isStringOrNull(value.provider_name) &&
    isFiniteNumberOrNull(value.latency) &&
    isFiniteNumberOrNull(value.moderation_latency) &&
    isFiniteNumberOrNull(value.generation_time) &&
    isStringOrNull(value.finish_reason) &&
    isStringOrNull(value.service_tier) &&
    isIntegerOrNull(value.tokens_prompt) &&
    isIntegerOrNull(value.tokens_completion) &&
    isIntegerOrNull(value.native_tokens_prompt) &&
    isIntegerOrNull(value.native_tokens_completion) &&
    isIntegerOrNull(value.native_tokens_completion_images) &&
    isIntegerOrNull(value.native_tokens_reasoning) &&
    isIntegerOrNull(value.native_tokens_cached) &&
    isIntegerOrNull(value.num_media_prompt) &&
    isIntegerOrNull(value.num_input_audio_prompt) &&
    isIntegerOrNull(value.num_media_completion) &&
    isIntegerOrNull(value.num_search_results) &&
    isIntegerOrNull(value.num_fetches) &&
    isStringOrNull(value.web_search_engine) &&
    isStringOrNull(value.origin) &&
    isFiniteNumberOrNull(value.usage) &&
    typeof value.is_byok === "boolean" &&
    isStringOrNull(value.native_finish_reason) &&
    isStringOrNull(value.external_user) &&
    isGenerationApiType(value.api_type) &&
    isStringOrNull(value.preset_id) &&
    isStringOrNull(value.router) &&
    isProviderResponses(value.provider_responses) &&
    isStringOrNull(value.user_agent) &&
    isStringOrNull(value.http_referer) &&
    hasValidOptionalGenerationFields(value)
  );
}

export function isGenerationResponse(
  value: unknown,
): value is GenerationResponse {
  return isRecord(value) && isGenerationData(value.data);
}

export function isResponseCacheAnalyticsResponse(
  value: unknown,
): value is ResponseCacheAnalyticsResponse {
  return (
    isRecord(value) &&
    value.object === "response_cache.analytics" &&
    Number.isInteger(value.cache_hits_30d) &&
    isFiniteNumber(value.cache_hit_rate_30d) &&
    Number.isInteger(value.cached_tokens_30d) &&
    Number.isInteger(value.cache_write_tokens_30d) &&
    Number.isInteger(value.savings_micro_usd_30d) &&
    Number.isInteger(value.active_entries) &&
    isOptionalInteger(value.requests_30d) &&
    isOptionalFiniteNumber(value.savings_30d) &&
    isOptionalInteger(value.stored_entries) &&
    isOptionalInteger(value.total_stored_hits)
  );
}

function isModel(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.object === "string"
  );
}

export function isModelListResponse(
  value: unknown,
): value is ModelListResponse {
  return (
    isRecord(value) &&
    typeof value.object === "string" &&
    Array.isArray(value.data) &&
    value.data.every(isModel)
  );
}

export function isModelCountResponse(
  value: unknown,
): value is ModelCountResponse {
  return (
    isRecord(value) &&
    isRecord(value.data) &&
    isNonnegativeInteger(value.data.count)
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isPricingValue(value: unknown): value is string | number {
  return typeof value === "string" || isFiniteNumber(value);
}

function isModelEndpointPricing(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isPricingValue(value.prompt) ||
    !isPricingValue(value.completion)
  ) {
    return false;
  }

  const optionalPricingValues = [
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
  ] as const;
  if (
    optionalPricingValues.some(
      (key) => value[key] !== undefined && !isPricingValue(value[key]),
    ) ||
    (value.discount !== undefined && !isFiniteNumber(value.discount)) ||
    (value.input_per_million_usd !== undefined &&
      !isFiniteNumber(value.input_per_million_usd)) ||
    (value.output_per_million_usd !== undefined &&
      !isFiniteNumber(value.output_per_million_usd))
  ) {
    return false;
  }

  if (value.long_context === undefined || value.long_context === null) {
    return true;
  }
  return (
    isRecord(value.long_context) &&
    Number.isInteger(value.long_context.prompt_token_threshold) &&
    isFiniteNumber(value.long_context.input_per_million_usd) &&
    isFiniteNumber(value.long_context.output_per_million_usd)
  );
}

function isModelEndpointPercentiles(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      isFiniteNumberOrNull(value.p50) &&
      isFiniteNumberOrNull(value.p75) &&
      isFiniteNumberOrNull(value.p90) &&
      isFiniteNumberOrNull(value.p99))
  );
}

function isModelEndpointModalities(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.input === undefined || isStringArray(value.input)) &&
    (value.output === undefined || isStringArray(value.output))
  );
}

function isModelEndpoint(value: unknown, validateModalities = true): boolean {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.model_id === "string" &&
    typeof value.model_name === "string" &&
    Number.isInteger(value.context_length) &&
    isModelEndpointPricing(value.pricing) &&
    typeof value.provider_name === "string" &&
    typeof value.tag === "string" &&
    isStringOrNull(value.quantization) &&
    isIntegerOrNull(value.max_completion_tokens) &&
    isIntegerOrNull(value.max_prompt_tokens) &&
    isStringArray(value.supported_parameters) &&
    isFiniteNumberOrNull(value.uptime_last_30m) &&
    isFiniteNumberOrNull(value.uptime_last_5m) &&
    isFiniteNumberOrNull(value.uptime_last_1d) &&
    typeof value.supports_implicit_caching === "boolean" &&
    isModelEndpointPercentiles(value.latency_last_30m) &&
    isModelEndpointPercentiles(value.throughput_last_30m) &&
    (value.sample_count === undefined ||
      isNonnegativeInteger(value.sample_count)) &&
    (value.status === undefined ||
      value.status === 0 ||
      value.status === -1 ||
      value.status === -2 ||
      value.status === -3 ||
      value.status === -5 ||
      value.status === -10) &&
    (value.telemetry_status === undefined ||
      value.telemetry_status === "observed" ||
      value.telemetry_status === "sample_insufficient") &&
    (value.id === undefined || typeof value.id === "string") &&
    (value.provider_id === undefined ||
      typeof value.provider_id === "string") &&
    (value.upstream_model === undefined ||
      typeof value.upstream_model === "string") &&
    (!validateModalities ||
      value.modalities === undefined ||
      isModelEndpointModalities(value.modalities)) &&
    (value.data_policy === undefined ||
      value.data_policy === "standard" ||
      value.data_policy === "configurable" ||
      value.data_policy === "zero-data-retention") &&
    (value.regions === undefined || isStringArray(value.regions)) &&
    (value.byok === undefined || typeof value.byok === "boolean") &&
    (value.shared_credits === undefined ||
      typeof value.shared_credits === "boolean") &&
    (value.zero_data_retention === undefined ||
      typeof value.zero_data_retention === "boolean")
  );
}

function isZdrEndpointQuantization(value: unknown): boolean {
  return (
    value === null ||
    value === "int4" ||
    value === "int8" ||
    value === "fp4" ||
    value === "fp6" ||
    value === "fp8" ||
    value === "fp16" ||
    value === "bf16" ||
    value === "fp32" ||
    value === "unknown"
  );
}

function isZdrEndpoint(value: unknown): boolean {
  return (
    isModelEndpoint(value, false) &&
    isRecord(value) &&
    isZdrEndpointQuantization(value.quantization)
  );
}

export function isZdrEndpointListResponse(
  value: unknown,
): value is ZdrEndpointListResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isZdrEndpoint)
  );
}

function isModelEndpointSummary(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const integerFields = [
    "total_endpoints",
    "available_endpoints",
    "unavailable_endpoints",
    "observed_available_endpoints",
    "observed_unavailable_endpoints",
    "sample_insufficient_endpoints",
    "zdr_endpoints",
    "byok_endpoints",
    "shared_credit_endpoints",
  ] as const;
  return (
    integerFields.every(
      (key) => value[key] === undefined || Number.isInteger(value[key]),
    ) &&
    (value.best_latency_p50 === undefined ||
      isFiniteNumberOrNull(value.best_latency_p50)) &&
    (value.lowest_input_price_per_million_usd === undefined ||
      isFiniteNumberOrNull(value.lowest_input_price_per_million_usd)) &&
    (value.lowest_output_price_per_million_usd === undefined ||
      isFiniteNumberOrNull(value.lowest_output_price_per_million_usd)) &&
    (value.data_policies === undefined || isStringArray(value.data_policies)) &&
    (value.providers === undefined || isStringArray(value.providers))
  );
}

function isModelEndpointsArchitecture(value: unknown): boolean {
  return (
    isRecord(value) &&
    Object.hasOwn(value, "tokenizer") &&
    Object.hasOwn(value, "instruct_type") &&
    Object.hasOwn(value, "modality") &&
    Object.hasOwn(value, "input_modalities") &&
    Object.hasOwn(value, "output_modalities")
  );
}

export function isModelEndpointsResponse(
  value: unknown,
): value is ModelEndpointsResponse {
  return (
    isRecord(value) &&
    isRecord(value.data) &&
    typeof value.data.id === "string" &&
    typeof value.data.name === "string" &&
    Number.isInteger(value.data.created) &&
    typeof value.data.description === "string" &&
    isModelEndpointsArchitecture(value.data.architecture) &&
    (value.data.summary === undefined ||
      isModelEndpointSummary(value.data.summary)) &&
    Array.isArray(value.data.endpoints) &&
    value.data.endpoints.every((endpoint) => isModelEndpoint(endpoint))
  );
}

function isProvider(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.slug === "string" &&
    typeof value.name === "string" &&
    isStringOrNull(value.privacy_policy_url) &&
    (value.datacenters === undefined ||
      (Array.isArray(value.datacenters) &&
        value.datacenters.every(
          (datacenter) => typeof datacenter === "string",
        ))) &&
    (value.headquarters === undefined ||
      typeof value.headquarters === "string") &&
    (value.terms_of_service_url === undefined ||
      isStringOrNull(value.terms_of_service_url)) &&
    (value.status_page_url === undefined ||
      isStringOrNull(value.status_page_url))
  );
}

export function isProviderListResponse(
  value: unknown,
): value is ProviderListResponse {
  return (
    isRecord(value) && Array.isArray(value.data) && value.data.every(isProvider)
  );
}

function isEmbedding(value: unknown): boolean {
  if (
    !isRecord(value) ||
    typeof value.object !== "string" ||
    !Number.isInteger(value.index)
  ) {
    return false;
  }
  return (
    typeof value.embedding === "string" ||
    (Array.isArray(value.embedding) && value.embedding.every(isFiniteNumber))
  );
}

export function isEmbeddingResponse(
  value: unknown,
): value is EmbeddingResponse {
  if (
    !isRecord(value) ||
    typeof value.object !== "string" ||
    typeof value.model !== "string" ||
    !Array.isArray(value.data) ||
    !value.data.every(isEmbedding)
  ) {
    return false;
  }
  if (value.usage === undefined) return true;
  return (
    isRecord(value.usage) &&
    isFiniteNumber(value.usage.prompt_tokens) &&
    isFiniteNumber(value.usage.total_tokens)
  );
}

function isTextCompletionChoice(value: unknown): boolean {
  return (
    isRecord(value) &&
    Number.isInteger(value.index) &&
    typeof value.text === "string" &&
    isStringOrNull(value.finish_reason) &&
    (value.logprobs === null || isRecord(value.logprobs))
  );
}

export function isTextCompletionResponse(
  value: unknown,
): value is TextCompletionResponse {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.object === "string" &&
    isFiniteNumber(value.created) &&
    typeof value.model === "string" &&
    Array.isArray(value.choices) &&
    value.choices.every(isTextCompletionChoice)
  );
}

export function isTextCompletionEvent(
  value: unknown,
): value is TextCompletionEvent {
  return isTextCompletionResponse(value);
}

function isChatChoice(value: unknown): boolean {
  return (
    isRecord(value) &&
    Number.isInteger(value.index) &&
    isRecord(value.message) &&
    typeof value.message.role === "string" &&
    isStringOrNull(value.message.content) &&
    isStringOrNull(value.finish_reason)
  );
}

function isChatChunkChoice(value: unknown): boolean {
  return (
    isRecord(value) &&
    Number.isInteger(value.index) &&
    isRecord(value.delta) &&
    isStringOrNull(value.finish_reason)
  );
}

function isChatErrorChunkChoice(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.index === undefined || Number.isInteger(value.index)) &&
    isRecord(value.delta) &&
    isStringOrNull(value.finish_reason)
  );
}

export function isChatCompletionResponse(
  value: unknown,
): value is ChatCompletionResponse {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.object === "string" &&
    isFiniteNumber(value.created) &&
    typeof value.model === "string" &&
    Array.isArray(value.choices) &&
    value.choices.every(isChatChoice)
  );
}

export function isChatCompletionEvent(
  value: unknown,
): value is ChatCompletionEvent {
  if (!isRecord(value) || !Array.isArray(value.choices)) {
    return false;
  }
  if (isRecord(value.error)) return value.choices.every(isChatErrorChunkChoice);
  if (!value.choices.every(isChatChunkChoice)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.object === "string" &&
    isFiniteNumber(value.created) &&
    typeof value.model === "string"
  );
}

export function isResponseObject(value: unknown): value is ResponseObject {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.object === "string" &&
    isFiniteNumber(value.created_at) &&
    isStringOrNull(value.model) &&
    Array.isArray(value.output) &&
    value.output.every(isRecord) &&
    typeof value.output_text === "string" &&
    typeof value.status === "string"
  );
}

export function isResponseEvent(value: unknown): value is ResponseEvent {
  return (
    isRecord(value) && typeof value.type === "string" && value.type.length > 0
  );
}
