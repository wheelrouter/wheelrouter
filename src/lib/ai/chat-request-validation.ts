import { createOpenAIErrorBody } from '#/lib/openai-compatible'
import { isExecutableChatServerTool } from '#/lib/ai/server-tools'

type ValidationResult = { ok: true } | { ok: false; response: Response }

const MAX_METADATA_KEYS = 16
const MAX_METADATA_KEY_LENGTH = 64
const MAX_METADATA_VALUE_LENGTH = 512
const MAX_PROMPT_CACHE_KEY_LENGTH = 256
const MAX_SESSION_ID_LENGTH = 256
const MAX_USER_ID_LENGTH = 256
const MAX_TRACE_KEYS = 32
const MAX_TRACE_KEY_LENGTH = 64
const MAX_TRACE_VALUE_LENGTH = 512
const MAX_IMAGE_CONFIG_DEPTH = 4
const MAX_IMAGE_CONFIG_ITEMS = 64
const MAX_IMAGE_CONFIG_STRING_LENGTH = 1024
const MAX_JSON_SCHEMA_NAME_LENGTH = 64
const MAX_STOP_ITEMS = 4
const MAX_PREDICTION_CONTENT_LENGTH = 65_536
const WEB_SEARCH_CONTEXT_SIZES = ['low', 'medium', 'high'] as const
const OPENROUTER_OUTPUT_MODALITIES = new Set(['audio', 'image', 'text'])
const OPENROUTER_PLUGIN_IDS = new Set([
  'auto-router',
  'context-compression',
  'file-parser',
  'fusion',
  'moderation',
  'pareto-router',
  'response-healing',
  'web',
  'web-fetch',
])
const MESSAGE_CONTENT_PART_TYPES = new Set([
  'file',
  'image_url',
  'input_audio',
  'input_video',
  'text',
  'video_url',
])

export function validateChatCompletionRequest(
  body: Record<string, unknown>,
): ValidationResult {
  const generationControls = validateGenerationControls(body)

  if (!generationControls.ok) {
    return generationControls
  }

  const responseFormat = validateResponseFormat(body.response_format)

  if (!responseFormat.ok) {
    return responseFormat
  }

  const messages = validateMessages(body.messages)

  if (!messages.ok) {
    return messages
  }

  const metadata = validateMetadata(body.metadata)

  if (!metadata.ok) {
    return metadata
  }

  const observability = validateObservabilityControls(body)

  if (!observability.ok) {
    return observability
  }

  const endUser = validateEndUserIdentifier(body.user)

  if (!endUser.ok) {
    return endUser
  }

  const toolControls = validateToolControls(body)

  if (!toolControls.ok) {
    return toolControls
  }

  const compatibilityControls = validateCompatibilityControls(body)

  if (!compatibilityControls.ok) {
    return compatibilityControls
  }

  const plugins = validatePlugins(body.plugins)

  if (!plugins.ok) {
    return plugins
  }

  const modalities = validateOutputModalities(body.modalities)

  if (!modalities.ok) {
    return modalities
  }

  const modelSelection = validateModelSelection(body)

  if (!modelSelection.ok) {
    return modelSelection
  }

  const modelFallbacks = validateModelFallbacks(body.models)

  if (!modelFallbacks.ok) {
    return modelFallbacks
  }

  const providerOptions = validateProviderOptions(body.provider)

  if (!providerOptions.ok) {
    return providerOptions
  }

  return validateUnsupportedOpenRouterControls(body)
}

function validateModelSelection(body: Record<string, unknown>): ValidationResult {
  const model = body.model

  if (typeof model !== 'undefined' && model !== null) {
    if (typeof model !== 'string' || model.trim().length === 0) {
      return invalidRequest(
        'model must be a non-empty string when provided. Omit model only when models[] supplies the fallback chain.',
        'invalid_model',
        'model',
      )
    }

    return { ok: true }
  }

  if (Array.isArray(body.models) && body.models.length > 0) {
    return { ok: true }
  }

  return invalidRequest(
    'Either model or models[] must be provided.',
    'invalid_model',
    'model',
  )
}

function validateGenerationControls(body: Record<string, unknown>): ValidationResult {
  if (
    typeof body.max_tokens === 'number' &&
    typeof body.max_completion_tokens === 'number' &&
    body.max_tokens !== body.max_completion_tokens
  ) {
    return invalidRequest(
      'max_tokens and max_completion_tokens must agree when both are provided.',
      'conflicting_output_token_limits',
      'max_completion_tokens',
    )
  }

  type NumericControl = {
    code: string
    exclusiveMin?: number
    input: unknown
    integer: boolean
    max?: number
    message: string
    min?: number
    param: string
  }

  const numericControls: Array<NumericControl> = [
    {
      code: 'unsupported_completion_count',
      input: body.n,
      integer: true,
      min: 1,
      max: 1,
      message: 'Only n=1 is supported for chat completions.',
      param: 'n',
    },
    {
      code: 'unsupported_completion_count',
      input: body.best_of,
      integer: true,
      min: 1,
      max: 1,
      message: 'Only best_of=1 is supported for chat completions.',
      param: 'best_of',
    },
    {
      code: 'invalid_temperature',
      input: body.temperature,
      integer: false,
      max: 2,
      message: 'temperature must be a number between 0 and 2.',
      min: 0,
      param: 'temperature',
    },
    {
      code: 'invalid_top_p',
      input: body.top_p,
      integer: false,
      max: 1,
      message: 'top_p must be a number between 0 and 1.',
      min: 0,
      param: 'top_p',
    },
    {
      code: 'invalid_top_k',
      input: body.top_k,
      integer: true,
      message: 'top_k must be a non-negative integer when provided.',
      min: 0,
      param: 'top_k',
    },
    {
      code: 'invalid_min_p',
      input: body.min_p,
      integer: false,
      max: 1,
      message: 'min_p must be a number between 0 and 1.',
      min: 0,
      param: 'min_p',
    },
    {
      code: 'invalid_top_a',
      input: body.top_a,
      integer: false,
      max: 1,
      message: 'top_a must be a number between 0 and 1.',
      min: 0,
      param: 'top_a',
    },
    {
      code: 'invalid_frequency_penalty',
      input: body.frequency_penalty,
      integer: false,
      max: 2,
      message: 'frequency_penalty must be a number between -2 and 2.',
      min: -2,
      param: 'frequency_penalty',
    },
    {
      code: 'invalid_presence_penalty',
      input: body.presence_penalty,
      integer: false,
      max: 2,
      message: 'presence_penalty must be a number between -2 and 2.',
      min: -2,
      param: 'presence_penalty',
    },
    {
      code: 'invalid_repetition_penalty',
      input: body.repetition_penalty,
      integer: false,
      max: 2,
      message: 'repetition_penalty must be a number between 0 and 2.',
      min: 0,
      param: 'repetition_penalty',
    },
    {
      code: 'invalid_max_tokens',
      input: body.max_tokens,
      integer: true,
      message: 'max_tokens must be a positive integer.',
      min: 1,
      param: 'max_tokens',
    },
    {
      code: 'invalid_max_completion_tokens',
      input: body.max_completion_tokens,
      integer: true,
      message: 'max_completion_tokens must be a positive integer.',
      min: 1,
      param: 'max_completion_tokens',
    },
    {
      code: 'invalid_seed',
      input: body.seed,
      integer: true,
      message: 'seed must be an integer when provided.',
      param: 'seed',
    },
    {
      code: 'invalid_top_logprobs',
      input: body.top_logprobs,
      integer: true,
      max: 20,
      message: 'top_logprobs must be an integer between 0 and 20.',
      min: 0,
      param: 'top_logprobs',
    },
  ]

  for (const control of numericControls) {
    if (typeof control.input === 'undefined' || control.input === null) {
      continue
    }

    if (
      typeof control.input !== 'number' ||
      !Number.isFinite(control.input) ||
      (control.integer && !Number.isInteger(control.input)) ||
      (typeof control.min === 'number' && control.input < control.min) ||
      (typeof control.exclusiveMin === 'number' &&
        control.input <= control.exclusiveMin) ||
      (typeof control.max === 'number' && control.input > control.max)
    ) {
      return invalidRequest(control.message, control.code, control.param)
    }
  }

  if (
    typeof body.top_logprobs !== 'undefined' &&
    body.top_logprobs !== null &&
    body.logprobs !== true
  ) {
    return invalidRequest(
      'top_logprobs requires logprobs to be true.',
      'invalid_top_logprobs',
      'top_logprobs',
    )
  }

  if (
    typeof body.verbosity !== 'undefined' &&
    body.verbosity !== 'low' &&
    body.verbosity !== 'medium' &&
    body.verbosity !== 'high' &&
    body.verbosity !== 'xhigh' &&
    body.verbosity !== 'max'
  ) {
    return invalidRequest(
      'verbosity must be one of low, medium, high, xhigh, or max when provided.',
      'invalid_verbosity',
      'verbosity',
    )
  }

  if (
    typeof body.structured_outputs !== 'undefined' &&
    body.structured_outputs !== null &&
    typeof body.structured_outputs !== 'boolean'
  ) {
    return invalidRequest(
      'structured_outputs must be a boolean or null when provided.',
      'invalid_structured_outputs',
      'structured_outputs',
    )
  }

  if (
    typeof body.service_tier !== 'undefined' &&
    body.service_tier !== null &&
    typeof body.service_tier !== 'string'
  ) {
    return invalidRequest(
      'service_tier must be a string or null when provided.',
      'invalid_service_tier',
      'service_tier',
    )
  }

  const prediction = validatePrediction(body.prediction)

  if (!prediction.ok) {
    return prediction
  }

  const reasoning = validateReasoningControls(body)

  if (!reasoning.ok) {
    return reasoning
  }

  return validateStop(body.stop)
}

function validateReasoningControls(body: Record<string, unknown>): ValidationResult {
  if (
    typeof body.include_reasoning !== 'undefined' &&
    body.include_reasoning !== null &&
    typeof body.include_reasoning !== 'boolean'
  ) {
    return invalidRequest(
      'include_reasoning must be a boolean or null when provided.',
      'invalid_include_reasoning',
      'include_reasoning',
    )
  }

  if (
    typeof body.reasoning_effort !== 'undefined' &&
    body.reasoning_effort !== null &&
    typeof body.reasoning_effort !== 'string'
  ) {
    return invalidRequest(
      'reasoning_effort must be a string or null when provided.',
      'invalid_reasoning_effort',
      'reasoning_effort',
    )
  }

  const input = body.reasoning

  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'reasoning must be an object when provided.',
      'invalid_reasoning',
      'reasoning',
    )
  }

  const reasoning = input as Record<string, unknown>

  if (
    typeof reasoning.effort !== 'undefined' &&
    reasoning.effort !== null &&
    typeof reasoning.effort !== 'string'
  ) {
    return invalidRequest(
      'reasoning.effort must be a string or null when provided.',
      'invalid_reasoning',
      'reasoning.effort',
    )
  }

  if (
    typeof reasoning.max_tokens !== 'undefined' &&
    reasoning.max_tokens !== null &&
    (typeof reasoning.max_tokens !== 'number' ||
      !Number.isInteger(reasoning.max_tokens) ||
      reasoning.max_tokens < 1)
  ) {
    return invalidRequest(
      'reasoning.max_tokens must be a positive integer when provided.',
      'invalid_reasoning',
      'reasoning.max_tokens',
    )
  }

  if (
    typeof reasoning.summary !== 'undefined' &&
    reasoning.summary !== null &&
    reasoning.summary !== 'auto' &&
    reasoning.summary !== 'concise' &&
    reasoning.summary !== 'detailed'
  ) {
    return invalidRequest(
      'reasoning.summary must be auto, concise, detailed, or null when provided.',
      'invalid_reasoning',
      'reasoning.summary',
    )
  }

  if (
    typeof reasoning.exclude !== 'undefined' &&
    reasoning.exclude !== null &&
    typeof reasoning.exclude !== 'boolean'
  ) {
    return invalidRequest(
      'reasoning.exclude must be a boolean or null when provided.',
      'invalid_reasoning',
      'reasoning.exclude',
    )
  }

  return { ok: true }
}

function validatePrediction(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'prediction must be an object when provided.',
      'invalid_prediction',
      'prediction',
    )
  }

  const prediction = input as Record<string, unknown>

  // OpenRouter exposes the OpenAI-style static content prediction object.
  // Keep this strictly shaped until each provider route is certified to accept
  // or translate the parameter; unsupported routes strip it before upstream.
  if (prediction.type !== 'content') {
    return invalidRequest(
      'prediction.type must be content when provided.',
      'invalid_prediction',
      'prediction.type',
    )
  }

  if (
    typeof prediction.content !== 'string' ||
    prediction.content.length === 0 ||
    prediction.content.length > MAX_PREDICTION_CONTENT_LENGTH
  ) {
    return invalidRequest(
      `prediction.content must be a non-empty string no longer than ${MAX_PREDICTION_CONTENT_LENGTH} characters.`,
      'invalid_prediction',
      'prediction.content',
    )
  }

  return { ok: true }
}

function validateToolControls(body: Record<string, unknown>): ValidationResult {
  const logitBias = validateLogitBias(body.logit_bias)

  if (!logitBias.ok) {
    return logitBias
  }

  const tools = validateObjectArray(body.tools, 'tools')

  if (!tools.ok) {
    return tools
  }

  const serverTools = validateOpenRouterServerTools(body.tools)

  if (!serverTools.ok) {
    return serverTools
  }

  const toolChoice = validateToolChoice(body.tool_choice)

  if (!toolChoice.ok) {
    return toolChoice
  }

  if (
    typeof body.parallel_tool_calls !== 'undefined' &&
    body.parallel_tool_calls !== null &&
    typeof body.parallel_tool_calls !== 'boolean'
  ) {
    return invalidRequest(
      'parallel_tool_calls must be a boolean or null when provided.',
      'invalid_parallel_tool_calls',
      'parallel_tool_calls',
    )
  }

  if (
    typeof body.max_tool_calls !== 'undefined' &&
    body.max_tool_calls !== null &&
    (typeof body.max_tool_calls !== 'number' ||
      !Number.isInteger(body.max_tool_calls) ||
      body.max_tool_calls < 0)
  ) {
    return invalidRequest(
      'max_tool_calls must be a non-negative integer or null when provided.',
      'invalid_max_tool_calls',
      'max_tool_calls',
    )
  }

  if (
    typeof body.user !== 'undefined' &&
    body.user !== null &&
    typeof body.user !== 'string'
  ) {
    return invalidRequest(
      'user must be a string or null when provided.',
      'invalid_user',
      'user',
    )
  }

  const debug = validateDebug(body.debug)

  if (!debug.ok) {
    return debug
  }

  return validateStopServerToolsWhen(body.stop_server_tools_when)
}

function validateStopServerToolsWhen(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!Array.isArray(input)) {
    return invalidRequest(
      'stop_server_tools_when must be an array of OpenRouter server-tool stop conditions or null.',
      'invalid_stop_server_tools_when',
      'stop_server_tools_when',
    )
  }

  if (input.length === 0) {
    return invalidRequest(
      'stop_server_tools_when must include at least one condition when provided.',
      'invalid_stop_server_tools_when',
      'stop_server_tools_when',
    )
  }

  for (const [index, condition] of input.entries()) {
    if (!condition || typeof condition !== 'object' || Array.isArray(condition)) {
      return invalidRequest(
        'stop_server_tools_when entries must be objects.',
        'invalid_stop_server_tools_when',
        `stop_server_tools_when.${index}`,
      )
    }

    const result = validateStopServerToolsWhenCondition(
      condition as Record<string, unknown>,
      `stop_server_tools_when.${index}`,
    )

    if (!result.ok) {
      return result
    }
  }

  return { ok: true }
}

function validateStopServerToolsWhenCondition(
  condition: Record<string, unknown>,
  param: string,
): ValidationResult {
  switch (condition.type) {
    case 'step_count_is':
      return validatePositiveInteger(condition.step_count, `${param}.step_count`)
    case 'has_tool_call':
      return validateNonEmptyString(condition.tool_name, `${param}.tool_name`)
    case 'max_tokens_used':
      return validatePositiveInteger(condition.max_tokens, `${param}.max_tokens`)
    case 'max_cost':
      return validateNonNegativeNumber(
        condition.max_cost_in_dollars,
        `${param}.max_cost_in_dollars`,
      )
    case 'finish_reason_is':
      return validateNonEmptyString(condition.reason, `${param}.reason`)
    default:
      return invalidRequest(
        'stop_server_tools_when.type must be step_count_is, has_tool_call, max_tokens_used, max_cost, or finish_reason_is.',
        'invalid_stop_server_tools_when',
        `${param}.type`,
      )
  }
}

function validatePositiveInteger(input: unknown, param: string): ValidationResult {
  if (typeof input === 'number' && Number.isInteger(input) && input > 0) {
    return { ok: true }
  }

  return invalidRequest(
    `${param} must be a positive integer.`,
    'invalid_stop_server_tools_when',
    param,
  )
}

function validateNonNegativeNumber(input: unknown, param: string): ValidationResult {
  if (typeof input === 'number' && Number.isFinite(input) && input >= 0) {
    return { ok: true }
  }

  return invalidRequest(
    `${param} must be a non-negative number.`,
    'invalid_stop_server_tools_when',
    param,
  )
}

function validateNonEmptyString(input: unknown, param: string): ValidationResult {
  if (typeof input === 'string' && input.trim().length > 0) {
    return { ok: true }
  }

  return invalidRequest(
    `${param} must be a non-empty string.`,
    'invalid_stop_server_tools_when',
    param,
  )
}

function validateCompatibilityControls(
  body: Record<string, unknown>,
): ValidationResult {
  for (const key of ['stream', 'logprobs'] as const) {
    const result = validateOptionalBooleanOrNull(body[key], key)

    if (!result.ok) {
      return result
    }
  }

  const streamOptions = validateStreamOptions(body.stream_options)

  if (!streamOptions.ok) {
    return streamOptions
  }

  const usage = validateUsageOptions(body.usage)

  if (!usage.ok) {
    return usage
  }

  const webSearchOptions = validateWebSearchOptions(body.web_search_options)

  if (!webSearchOptions.ok) {
    return webSearchOptions
  }

  const imageConfig = validateImageConfig(body.image_config)

  if (!imageConfig.ok) {
    return imageConfig
  }

  const route = validateRouteOptions(body.route)

  if (!route.ok) {
    return route
  }

  const cacheControl = validateCacheControl(body.cache_control)

  if (!cacheControl.ok) {
    return cacheControl
  }

  return validatePromptCacheKey(body.prompt_cache_key)
}

function validateOptionalBooleanOrNull(
  input: unknown,
  param: string,
): ValidationResult {
  if (typeof input === 'undefined' || input === null || typeof input === 'boolean') {
    return { ok: true }
  }

  return invalidRequest(
    `${param} must be a boolean or null when provided.`,
    `invalid_${param}`,
    param,
  )
}

function validateStreamOptions(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'stream_options must be an object when provided.',
      'invalid_stream_options',
      'stream_options',
    )
  }

  const includeUsage = (input as Record<string, unknown>).include_usage

  if (
    typeof includeUsage !== 'undefined' &&
    includeUsage !== null &&
    typeof includeUsage !== 'boolean'
  ) {
    return invalidRequest(
      'stream_options.include_usage must be a boolean or null when provided.',
      'invalid_stream_options',
      'stream_options.include_usage',
    )
  }

  return { ok: true }
}

function validateUsageOptions(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'usage must be an object when provided.',
      'invalid_usage',
      'usage',
    )
  }

  const include = (input as Record<string, unknown>).include

  if (
    typeof include !== 'undefined' &&
    include !== null &&
    typeof include !== 'boolean'
  ) {
    return invalidRequest(
      'usage.include must be a boolean or null when provided.',
      'invalid_usage',
      'usage.include',
    )
  }

  return { ok: true }
}

function validateWebSearchOptions(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'web_search_options must be an object when provided.',
      'invalid_web_search_options',
      'web_search_options',
    )
  }

  const contextSize = (input as Record<string, unknown>).search_context_size

  // OpenRouter exposes this as a web-search control. The gateway validates the
  // public shape now, then strips it before upstream calls until server-side
  // web search execution is implemented and certified per route.
  if (
    typeof contextSize !== 'undefined' &&
    contextSize !== null &&
    !WEB_SEARCH_CONTEXT_SIZES.includes(
      contextSize as (typeof WEB_SEARCH_CONTEXT_SIZES)[number],
    )
  ) {
    return invalidRequest(
      'web_search_options.search_context_size must be low, medium, high, or null when provided.',
      'invalid_web_search_options',
      'web_search_options.search_context_size',
    )
  }

  return { ok: true }
}

function validateCacheControl(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'cache_control must be an object when provided.',
      'invalid_cache_control',
      'cache_control',
    )
  }

  const control = input as Record<string, unknown>

  if (control.type !== 'ephemeral') {
    return invalidRequest(
      'cache_control.type must be ephemeral when cache_control is provided.',
      'invalid_cache_control',
      'cache_control.type',
    )
  }

  // OpenRouter documents 5m and 1h today, while its SDK schema explicitly
  // allows future ttl strings. Validate the type, not a hard-coded value list.
  if (typeof control.ttl !== 'undefined' && typeof control.ttl !== 'string') {
    return invalidRequest(
      'cache_control.ttl must be a string when provided.',
      'invalid_cache_control',
      'cache_control.ttl',
    )
  }

  return { ok: true }
}

function validatePromptCacheKey(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  // OpenRouter-compatible clients may send prompt_cache_key for provider-side
  // caching. Runtime caching is still provider-certified separately, so validate
  // the public shape here and strip it before unsupported adapters.
  if (typeof input !== 'string') {
    return invalidRequest(
      'prompt_cache_key must be a string when provided.',
      'invalid_prompt_cache_key',
      'prompt_cache_key',
    )
  }

  if (input.length > MAX_PROMPT_CACHE_KEY_LENGTH) {
    return invalidRequest(
      `prompt_cache_key must be ${MAX_PROMPT_CACHE_KEY_LENGTH} characters or fewer.`,
      'invalid_prompt_cache_key',
      'prompt_cache_key',
    )
  }

  return { ok: true }
}

function validateImageConfig(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'image_config must be an object when provided.',
      'invalid_image_config',
      'image_config',
    )
  }

  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const param = `image_config.${key}`

    // OpenRouter keeps image_config provider-specific, but the current public
    // schema only allows string, number, or array values. Keep nested objects
    // out of the gateway boundary so unsupported provider configs cannot leak
    // through as accidental private API.
    if (typeof value === 'string') {
      if (value.length <= MAX_IMAGE_CONFIG_STRING_LENGTH) {
        continue
      }

      return invalidRequest(
        `${param} must be ${MAX_IMAGE_CONFIG_STRING_LENGTH} characters or fewer.`,
        'invalid_image_config',
        param,
      )
    }

    if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        continue
      }

      return invalidRequest(
        `${param} must be a finite number.`,
        'invalid_image_config',
        param,
      )
    }

    if (Array.isArray(value)) {
      const result = validateJsonSafeValue(value, param, {
        code: 'invalid_image_config',
        maxDepth: MAX_IMAGE_CONFIG_DEPTH,
        maxItems: MAX_IMAGE_CONFIG_ITEMS,
        maxStringLength: MAX_IMAGE_CONFIG_STRING_LENGTH,
      })

      if (result.ok) {
        continue
      }

      return result
    }

    return invalidRequest(
      `${param} must be a string, number, or array.`,
      'invalid_image_config',
      param,
    )
  }

  return { ok: true }
}

function validateRouteOptions(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  // OpenRouter now exposes route only as a deprecated string alias. Accept
  // future string values, but reject the older object-like shape so callers do
  // not assume this gateway supports custom route presets.
  if (typeof input === 'string') {
    return { ok: true }
  }

  return invalidRequest(
    'route must be a string or null when provided.',
    'invalid_route',
    'route',
  )
}

function validateJsonSafeValue(
  input: unknown,
  param: string,
  limits: {
    code: string
    maxDepth: number
    maxItems: number
    maxStringLength: number
  },
  depth = 0,
): ValidationResult {
  if (input === null || typeof input === 'boolean') {
    return { ok: true }
  }

  if (typeof input === 'string') {
    return input.length <= limits.maxStringLength
      ? { ok: true }
      : invalidRequest(
          `${param} string values must be ${limits.maxStringLength} characters or fewer.`,
          limits.code,
          param,
        )
  }

  if (typeof input === 'number') {
    return Number.isFinite(input)
      ? { ok: true }
      : invalidRequest(
          `${param} number values must be finite.`,
          limits.code,
          param,
        )
  }

  if (!input || typeof input !== 'object') {
    return invalidRequest(
      `${param} must contain only JSON-safe values.`,
      limits.code,
      param,
    )
  }

  if (depth >= limits.maxDepth) {
    return invalidRequest(
      `${param} is nested too deeply.`,
      limits.code,
      param,
    )
  }

  const entries = Array.isArray(input)
    ? input.map((value, index) => [String(index), value] as const)
    : Object.entries(input as Record<string, unknown>)

  if (entries.length > limits.maxItems) {
    return invalidRequest(
      `${param} may contain at most ${limits.maxItems} entries per object or array.`,
      limits.code,
      param,
    )
  }

  for (const [key, value] of entries) {
    // `image_config` is intentionally provider-flexible in OpenRouter. Bound
    // the value tree here so unsupported image hints remain cheap to inspect
    // and safe to strip before forwarding.
    const result = validateJsonSafeValue(
      value,
      `${param}.${key}`,
      limits,
      depth + 1,
    )

    if (!result.ok) {
      return result
    }
  }

  return { ok: true }
}

function validateLogitBias(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'logit_bias must be an object mapping token ids to numbers.',
      'invalid_logit_bias',
      'logit_bias',
    )
  }

  for (const [token, bias] of Object.entries(input as Record<string, unknown>)) {
    if (token.trim().length === 0) {
      return invalidRequest(
        'logit_bias token ids must be non-empty strings.',
        'invalid_logit_bias',
        'logit_bias',
      )
    }

    if (
      typeof bias !== 'number' ||
      !Number.isFinite(bias) ||
      bias < -100 ||
      bias > 100
    ) {
      return invalidRequest(
        'logit_bias values must be finite numbers between -100 and 100.',
        'invalid_logit_bias',
        `logit_bias.${token}`,
      )
    }
  }

  return { ok: true }
}

function validateObjectArray(input: unknown, param: string): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!Array.isArray(input)) {
    return invalidRequest(
      `${param} must be an array of objects when provided.`,
      `invalid_${param}`,
      param,
    )
  }

  const invalidIndex = input.findIndex(
    (item) => !item || typeof item !== 'object' || Array.isArray(item),
  )

  if (invalidIndex >= 0) {
    return invalidRequest(
      `${param} entries must be objects.`,
      `invalid_${param}`,
      `${param}.${invalidIndex}`,
    )
  }

  return { ok: true }
}

function validateOpenRouterServerTools(input: unknown): ValidationResult {
  if (!Array.isArray(input)) {
    return { ok: true }
  }

  const serverToolIndex = input.findIndex((tool) => {
    if (!tool || typeof tool !== 'object' || Array.isArray(tool)) {
      return false
    }

    const type = (tool as Record<string, unknown>).type

    return (
      typeof type === 'string' &&
      type !== 'function' &&
      !isExecutableChatServerTool(type)
    )
  })

  if (serverToolIndex < 0) {
    return { ok: true }
  }

  const type = (input[serverToolIndex] as Record<string, unknown>).type

  // OpenRouter server tools and tool shorthands are gateway-side orchestration
  // features. Treat every non-function tool type as unsupported until the
  // gateway owns the execution loop; otherwise an unknown future tool could be
  // silently forwarded to an upstream provider as a malformed OpenAI tool.
  return invalidRequest(
    `${String(type)} server tools are not enabled on this gateway yet.`,
    'unsupported_openrouter_parameter',
    `tools.${serverToolIndex}.type`,
  )
}

function validateToolChoice(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (input === 'none' || input === 'auto' || input === 'required') {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'tool_choice must be one of none, auto, required, or a supported object shape.',
      'invalid_tool_choice',
      'tool_choice',
    )
  }

  const choice = input as Record<string, unknown>
  const type = choice.type

  if (type === 'function') {
    if (!choice.function || typeof choice.function !== 'object' || Array.isArray(choice.function)) {
      return invalidRequest(
        'tool_choice.function must be an object when type is function.',
        'invalid_tool_choice',
        'tool_choice.function',
      )
    }

    const fn = choice.function as Record<string, unknown>

    if (typeof fn.name !== 'string' || fn.name.trim().length === 0) {
      return invalidRequest(
        'tool_choice.function.name must be a non-empty string.',
        'invalid_tool_choice',
        'tool_choice.function.name',
      )
    }

    return { ok: true }
  }

  if (typeof type === 'string' && type !== 'function') {
    // Server-tool selection requires the gateway to execute that tool before
    // forwarding the model call. Accept future OpenRouter server-tool names at
    // the schema boundary, but fail fast until orchestration is implemented.
    return invalidRequest(
      `${type} server tool choices are not enabled on this gateway yet.`,
      'unsupported_openrouter_parameter',
      'tool_choice.type',
    )
  }

  return invalidRequest(
    'tool_choice.type must be function or a server-tool type string.',
    'invalid_tool_choice',
    'tool_choice.type',
  )
}

function validateDebug(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'debug must be an object when provided.',
      'invalid_debug',
      'debug',
    )
  }

  const record = input as Record<string, unknown>

  // OpenRouter currently exposes streaming debug options. Keep this permissive
  // for future debug keys while still rejecting non-JSON-safe values that would
  // make request inspection unpredictable.
  for (const [key, value] of Object.entries(record)) {
    if (
      value !== null &&
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      return invalidRequest(
        'debug values must be strings, numbers, booleans, or null.',
        'invalid_debug',
        `debug.${key}`,
      )
    }
  }

  return { ok: true }
}

function validateStop(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (typeof input === 'string') {
    return { ok: true }
  }

  if (Array.isArray(input)) {
    if (input.length > MAX_STOP_ITEMS) {
      return invalidRequest(
        `stop may contain at most ${MAX_STOP_ITEMS} entries.`,
        'invalid_stop',
        'stop',
      )
    }

    const invalidIndex = input.findIndex((item) => typeof item !== 'string')

    if (invalidIndex >= 0) {
      return invalidRequest(
        'stop array entries must be strings.',
        'invalid_stop',
        `stop.${invalidIndex}`,
      )
    }

    return { ok: true }
  }

  // OpenRouter's public contract is intentionally narrow here. Reject legacy
  // provider-specific stop objects at the compatibility boundary so callers do
  // not depend on undocumented gateway-only forwarding behavior.
  return invalidRequest(
    'stop must be a string, an array of strings, or null.',
    'invalid_stop',
    'stop',
  )
}

function validateResponseFormat(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'response_format must be an object.',
      'invalid_response_format',
      'response_format',
    )
  }

  const responseFormat = input as Record<string, unknown>

  // OpenRouter/OpenAI response formats are discriminated by `type`. Requiring
  // the discriminator at the edge keeps provider adapters from receiving an
  // ambiguous object that could mean different things to different vendors.
  if (typeof responseFormat.type === 'undefined') {
    return invalidRequest(
      'response_format.type must be provided.',
      'invalid_response_format',
      'response_format.type',
    )
  }

  if (
    responseFormat.type !== 'json_object' &&
    responseFormat.type !== 'json_schema' &&
    responseFormat.type !== 'text' &&
    responseFormat.type !== 'grammar' &&
    responseFormat.type !== 'python'
  ) {
    return invalidRequest(
      'response_format.type must be text, json_object, json_schema, grammar, or python.',
      'invalid_response_format',
      'response_format.type',
    )
  }

  if (responseFormat.type === 'grammar') {
    if (
      typeof responseFormat.grammar !== 'string' ||
      responseFormat.grammar.trim().length === 0
    ) {
      return invalidRequest(
        'response_format.grammar must be a non-empty string when type is grammar.',
        'invalid_response_format',
        'response_format.grammar',
      )
    }

    // OpenRouter grammar formatting requires provider-specific constrained
    // decoding. Recognize the official shape now, but fail fast until a route
    // is certified so unsupported grammars never leak to upstream providers.
    return invalidRequest(
      'response_format.type=grammar is not enabled on this gateway yet.',
      'unsupported_openrouter_parameter',
      'response_format.type',
    )
  }

  if (responseFormat.type === 'python') {
    return invalidRequest(
      'response_format.type=python is not enabled on this gateway yet.',
      'unsupported_openrouter_parameter',
      'response_format.type',
    )
  }

  if (responseFormat.type !== 'json_schema') {
    return { ok: true }
  }

  const jsonSchema = responseFormat.json_schema

  if (!jsonSchema || typeof jsonSchema !== 'object' || Array.isArray(jsonSchema)) {
    return invalidRequest(
      'response_format.json_schema must be an object when type is json_schema.',
      'invalid_json_schema',
      'response_format.json_schema',
    )
  }

  const schemaConfig = jsonSchema as Record<string, unknown>

  if (
    typeof schemaConfig.name !== 'string' ||
    schemaConfig.name.trim().length === 0 ||
    schemaConfig.name.length > MAX_JSON_SCHEMA_NAME_LENGTH
  ) {
    return invalidRequest(
      `response_format.json_schema.name must be a non-empty string no longer than ${MAX_JSON_SCHEMA_NAME_LENGTH} characters.`,
      'invalid_json_schema_name',
      'response_format.json_schema.name',
    )
  }

  if (
    typeof schemaConfig.schema !== 'undefined' &&
    (!schemaConfig.schema ||
      typeof schemaConfig.schema !== 'object' ||
      Array.isArray(schemaConfig.schema))
  ) {
    return invalidRequest(
      'response_format.json_schema.schema must be an object.',
      'invalid_json_schema',
      'response_format.json_schema.schema',
    )
  }

  if (
    typeof schemaConfig.strict !== 'undefined' &&
    schemaConfig.strict !== null &&
    typeof schemaConfig.strict !== 'boolean'
  ) {
    return invalidRequest(
      'response_format.json_schema.strict must be a boolean when provided.',
      'invalid_json_schema_strict',
      'response_format.json_schema.strict',
    )
  }

  return { ok: true }
}

function validateMessages(input: unknown): ValidationResult {
  if (!Array.isArray(input)) {
    return invalidRequest(
      'messages must be a non-empty array of chat messages.',
      'invalid_messages',
      'messages',
    )
  }

  if (input.length === 0) {
    return invalidRequest(
      'messages must contain at least one chat message.',
      'invalid_messages',
      'messages',
    )
  }

  for (const [index, item] of input.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return invalidRequest(
        'Each message must be an object.',
        'invalid_message',
        `messages.${index}`,
      )
    }

    const message = item as Record<string, unknown>

    if (
      message.role !== 'system' &&
      message.role !== 'user' &&
      message.role !== 'developer' &&
      message.role !== 'assistant' &&
      message.role !== 'tool'
    ) {
      return invalidRequest(
        'message.role must be one of system, developer, user, assistant, or tool.',
        'invalid_message_role',
        `messages.${index}.role`,
      )
    }

    const content = message.content

    if (
      typeof content !== 'string' &&
      content !== null &&
      !Array.isArray(content)
    ) {
      return invalidRequest(
        'message.content must be a string, null, or an array of content parts.',
        'invalid_message_content',
        `messages.${index}.content`,
      )
    }

    if (Array.isArray(content)) {
      const parts = validateMessageContentParts(content, index, message.role)

      if (!parts.ok) {
        return parts
      }
    }

    if (
      typeof message.name !== 'undefined' &&
      typeof message.name !== 'string'
    ) {
      return invalidRequest(
        'message.name must be a string when provided.',
        'invalid_message_name',
        `messages.${index}.name`,
      )
    }

    if (
      typeof message.tool_call_id !== 'undefined' &&
      typeof message.tool_call_id !== 'string'
    ) {
      return invalidRequest(
        'message.tool_call_id must be a string when provided.',
        'invalid_message_tool_call_id',
        `messages.${index}.tool_call_id`,
      )
    }

    if (
      typeof message.tool_calls !== 'undefined' &&
      (!Array.isArray(message.tool_calls) ||
        message.tool_calls.some(
          (toolCall) =>
            !toolCall || typeof toolCall !== 'object' || Array.isArray(toolCall),
        ))
    ) {
      return invalidRequest(
        'message.tool_calls must be an array of objects when provided.',
        'invalid_message_tool_calls',
        `messages.${index}.tool_calls`,
      )
    }
  }

  // This deliberately validates the public OpenRouter/OpenAI message shape, not
  // provider-specific execution support. Provider adapters still own detailed
  // normalization because multimodal content requirements differ by upstream
  // model and certified route.
  return { ok: true }
}

function validateMessageContentParts(
  parts: Array<unknown>,
  messageIndex: number,
  role: unknown,
): ValidationResult {
  for (const [partIndex, input] of parts.entries()) {
    const param = `messages.${messageIndex}.content.${partIndex}`

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return invalidRequest(
        'message content parts must be objects.',
        'invalid_message_content',
        param,
      )
    }

    const part = input as Record<string, unknown>

    if (typeof part.type !== 'string' || !MESSAGE_CONTENT_PART_TYPES.has(part.type)) {
      return invalidRequest(
        'message content part type must be one of text, image_url, input_audio, input_video, video_url, or file.',
        'invalid_message_content',
        `${param}.type`,
      )
    }

    // OpenRouter's developer message content currently allows strings or text
    // parts only. Enforcing that at the edge prevents accidental image/audio
    // payloads from being treated as developer instructions by provider
    // adapters that flatten developer/system messages into one text prompt.
    if (role === 'developer' && part.type !== 'text') {
      return invalidRequest(
        'developer message content parts must be text parts.',
        'invalid_message_content',
        `${param}.type`,
      )
    }

    const result = validateMessageContentPartPayload(part, param)

    if (!result.ok) {
      return result
    }
  }

  return { ok: true }
}

function validateMessageContentPartPayload(
  part: Record<string, unknown>,
  param: string,
): ValidationResult {
  switch (part.type) {
    case 'text':
      return typeof part.text === 'string'
        ? { ok: true }
        : invalidRequest(
            'text content parts must include a string text field.',
            'invalid_message_content',
            `${param}.text`,
          )
    case 'image_url':
      return validateObjectWithStringField(part.image_url, 'url', `${param}.image_url`)
    case 'input_audio': {
      const inputAudio = part.input_audio

      if (!inputAudio || typeof inputAudio !== 'object' || Array.isArray(inputAudio)) {
        return invalidRequest(
          'input_audio content parts must include an input_audio object.',
          'invalid_message_content',
          `${param}.input_audio`,
        )
      }

      const audio = inputAudio as Record<string, unknown>

      if (typeof audio.data !== 'string') {
        return invalidRequest(
          'input_audio.data must be a string.',
          'invalid_message_content',
          `${param}.input_audio.data`,
        )
      }

      return typeof audio.format === 'string'
        ? { ok: true }
        : invalidRequest(
            'input_audio.format must be a string.',
            'invalid_message_content',
            `${param}.input_audio.format`,
          )
    }
    case 'input_video':
    case 'video_url':
      return validateObjectWithStringField(part.video_url, 'url', `${param}.video_url`)
    case 'file':
      return validateFileContentPart(part.file, `${param}.file`)
    default:
      return { ok: true }
  }
}

function validateObjectWithStringField(
  input: unknown,
  field: string,
  param: string,
): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      `${param} must be an object.`,
      'invalid_message_content',
      param,
    )
  }

  return typeof (input as Record<string, unknown>)[field] === 'string'
    ? { ok: true }
    : invalidRequest(
        `${param}.${field} must be a string.`,
        'invalid_message_content',
        `${param}.${field}`,
      )
}

function validateFileContentPart(input: unknown, param: string): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'file content parts must include a file object.',
      'invalid_message_content',
      param,
    )
  }

  const file = input as Record<string, unknown>
  const hasFileData = typeof file.file_data === 'string'
  const hasFileId = typeof file.file_id === 'string'

  if (!hasFileData && !hasFileId) {
    return invalidRequest(
      'file content parts must include file_data or file_id.',
      'invalid_message_content',
      `${param}.file_data`,
    )
  }

  if (typeof file.filename !== 'undefined' && typeof file.filename !== 'string') {
    return invalidRequest(
      'file.filename must be a string when provided.',
      'invalid_message_content',
      `${param}.filename`,
    )
  }

  return { ok: true }
}

function validateObservabilityControls(body: Record<string, unknown>): ValidationResult {
  const sessionId = body.session_id

  if (typeof sessionId !== 'undefined' && sessionId !== null) {
    if (typeof sessionId !== 'string' || sessionId.length > MAX_SESSION_ID_LENGTH) {
      return invalidRequest(
        `session_id must be a string no longer than ${MAX_SESSION_ID_LENGTH} characters.`,
        'invalid_session_id',
        'session_id',
      )
    }
  }

  const trace = body.trace

  if (typeof trace === 'undefined' || trace === null) {
    return { ok: true }
  }

  if (typeof trace === 'string') {
    return trace.length <= MAX_TRACE_VALUE_LENGTH
      ? { ok: true }
      : invalidRequest(
          `trace must be ${MAX_TRACE_VALUE_LENGTH} characters or fewer when provided as a string.`,
          'invalid_trace',
          'trace',
        )
  }

  if (!trace || typeof trace !== 'object' || Array.isArray(trace)) {
    return invalidRequest(
      'trace must be a string or JSON object when provided.',
      'invalid_trace',
      'trace',
    )
  }

  const entries = Object.entries(trace as Record<string, unknown>)

  if (entries.length > MAX_TRACE_KEYS) {
    return invalidRequest(
      `trace may contain at most ${MAX_TRACE_KEYS} keys.`,
      'invalid_trace',
      'trace',
    )
  }

  for (const [key, value] of entries) {
    if (key.length === 0 || key.length > MAX_TRACE_KEY_LENGTH) {
      return invalidRequest(
        `trace keys must be between 1 and ${MAX_TRACE_KEY_LENGTH} characters.`,
        'invalid_trace_key',
        'trace',
      )
    }

    // OpenRouter trace objects are intentionally flexible for downstream
    // observability integrations. Keep the gateway boundary JSON-safe and
    // compact while preserving common custom metadata shapes.
    if (
      value !== null &&
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      return invalidRequest(
        'trace values must be strings, numbers, booleans, or null.',
        'invalid_trace_value',
        `trace.${key}`,
      )
    }

    if (typeof value === 'string' && value.length > MAX_TRACE_VALUE_LENGTH) {
      return invalidRequest(
        `trace string values must be ${MAX_TRACE_VALUE_LENGTH} characters or fewer.`,
        'invalid_trace_value',
        `trace.${key}`,
      )
    }
  }

  return { ok: true }
}

function validateEndUserIdentifier(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  // OpenRouter exposes `user` as an OpenAI-compatible end-user identifier.
  // Keep it compact because it may be forwarded to upstream providers and can
  // appear in provider-side abuse monitoring, logs, or analytics.
  if (typeof input !== 'string' || input.length > MAX_USER_ID_LENGTH) {
    return invalidRequest(
      `user must be a string no longer than ${MAX_USER_ID_LENGTH} characters.`,
      'invalid_user',
      'user',
    )
  }

  return { ok: true }
}

function validateMetadata(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'metadata must be an object with string keys and string values.',
      'invalid_metadata',
      'metadata',
    )
  }

  const entries = Object.entries(input as Record<string, unknown>)

  if (entries.length > MAX_METADATA_KEYS) {
    return invalidRequest(
      `metadata may contain at most ${MAX_METADATA_KEYS} keys.`,
      'metadata_too_large',
      'metadata',
    )
  }

  for (const [key, value] of entries) {
    if (key.length === 0 || key.length > MAX_METADATA_KEY_LENGTH) {
      return invalidRequest(
        `metadata keys must be between 1 and ${MAX_METADATA_KEY_LENGTH} characters.`,
        'invalid_metadata_key',
        'metadata',
      )
    }

    if (typeof value !== 'string') {
      return invalidRequest(
        'metadata values must be strings.',
        'invalid_metadata_value',
        `metadata.${key}`,
      )
    }

    if (value.length > MAX_METADATA_VALUE_LENGTH) {
      return invalidRequest(
        `metadata values must be ${MAX_METADATA_VALUE_LENGTH} characters or fewer.`,
        'invalid_metadata_value',
        `metadata.${key}`,
      )
    }
  }

  return { ok: true }
}

function validateOutputModalities(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!Array.isArray(input)) {
    return invalidRequest(
      'modalities must be an array. This gateway currently supports text output only.',
      'invalid_modalities',
      'modalities',
    )
  }

  const invalidIndex = input.findIndex(
    (item) => typeof item !== 'string' || !OPENROUTER_OUTPUT_MODALITIES.has(item),
  )

  if (invalidIndex >= 0) {
    return invalidRequest(
      'modalities entries must be OpenRouter output modalities: text, image, or audio.',
      'invalid_modalities',
      `modalities.${invalidIndex}`,
    )
  }

  const unsupported = input.find((item) => item !== 'text')

  if (unsupported) {
    return invalidRequest(
      `Unsupported output modality: ${String(unsupported)}. This gateway currently supports text output only.`,
      'unsupported_output_modality',
      'modalities',
    )
  }

  return { ok: true }
}

function validateModelFallbacks(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!Array.isArray(input)) {
    return invalidRequest(
      'models must be an ordered array of model id strings.',
      'invalid_models',
      'models',
    )
  }

  const invalidIndex = input.findIndex(
    (item) => typeof item !== 'string' || item.trim().length === 0,
  )

  if (invalidIndex >= 0) {
    return invalidRequest(
      'models entries must be non-empty model id strings.',
      'invalid_models',
      `models.${invalidIndex}`,
    )
  }

  return { ok: true }
}

function validateProviderOptions(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'provider must be an object when provided.',
      'invalid_provider',
      'provider',
    )
  }

  const provider = input as Record<string, unknown>
  const unknownKey = findUnknownProviderKey(provider)

  if (unknownKey) {
    return invalidRequest(
      `provider.${unknownKey} is not a supported OpenRouter provider preference.`,
      'invalid_provider',
      `provider.${unknownKey}`,
    )
  }

  for (const key of ['only', 'ignore', 'order', 'quantizations']) {
    const result = validateStringArray(provider[key], `provider.${key}`)

    if (!result.ok) {
      return result
    }
  }

  for (const key of [
    'allow_fallbacks',
    'require_parameters',
    'zdr',
    'enforce_distillable_text',
  ]) {
    const result = validateOptionalBoolean(provider[key], `provider.${key}`)

    if (!result.ok) {
      return result
    }
  }

  const dataCollection = provider.data_collection

  if (
    typeof dataCollection !== 'undefined' &&
    dataCollection !== null &&
    typeof dataCollection !== 'string'
  ) {
    return invalidRequest(
      'provider.data_collection must be a string or null.',
      'invalid_provider_data_collection',
      'provider.data_collection',
    )
  }

  const sort = validateProviderSort(provider.sort)

  if (!sort.ok) {
    return sort
  }

  const maxPrice = validateProviderMaxPrice(provider.max_price)

  if (!maxPrice.ok) {
    return maxPrice
  }

  for (const [key, param] of [
    [provider.preferred_min_throughput, 'provider.preferred_min_throughput'],
    [provider.preferred_max_latency, 'provider.preferred_max_latency'],
  ] as const) {
    const result = validateProviderPreference(key, param)

    if (!result.ok) {
      return result
    }
  }

  return { ok: true }
}

const supportedProviderKeys = new Set([
  'allow_fallbacks',
  'data_collection',
  'enforce_distillable_text',
  'ignore',
  'max_price',
  'only',
  'order',
  'preferred_max_latency',
  'preferred_min_throughput',
  'quantizations',
  'require_parameters',
  'sort',
  'zdr',
])

function findUnknownProviderKey(provider: Record<string, unknown>) {
  // OpenRouter's ProviderPreferences schema is closed. Keep this gateway strict
  // at the public boundary so misspelled or gateway-only routing controls do not
  // get silently stripped before provider selection. Runtime routing still
  // understands a few internal aliases, but the public API boundary stays
  // aligned to OpenRouter's snake_case request contract.
  return Object.keys(provider).find((key) => !supportedProviderKeys.has(key))
}

function validateStringArray(input: unknown, param: string): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!Array.isArray(input)) {
    return invalidRequest(
      `${param} must be an array of strings.`,
      'invalid_provider',
      param,
    )
  }

  const invalidIndex = input.findIndex(
    (item) => typeof item !== 'string' || item.trim().length === 0,
  )

  if (invalidIndex >= 0) {
    return invalidRequest(
      `${param} entries must be non-empty strings.`,
      'invalid_provider',
      `${param}.${invalidIndex}`,
    )
  }

  return { ok: true }
}

function validateOptionalBoolean(input: unknown, param: string): ValidationResult {
  if (typeof input === 'undefined' || input === null || typeof input === 'boolean') {
    return { ok: true }
  }

  return invalidRequest(
    `${param} must be a boolean when provided.`,
    'invalid_provider',
    param,
  )
}

function validateProviderSort(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (typeof input === 'string') {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'provider.sort must be a string, null, or an object with by/partition.',
      'invalid_provider_sort',
      'provider.sort',
    )
  }

  const sort = input as Record<string, unknown>

  // OpenRouter documents current sort strings but marks the SDK schema as
  // unknown-values allow. Validate string-ness instead of freezing the enum.
  if (typeof sort.by !== 'undefined' && sort.by !== null && typeof sort.by !== 'string') {
    return invalidRequest(
      'provider.sort.by must be a string or null.',
      'invalid_provider_sort',
      'provider.sort.by',
    )
  }

  if (
    typeof sort.partition !== 'undefined' &&
    sort.partition !== null &&
    typeof sort.partition !== 'string'
  ) {
    return invalidRequest(
      'provider.sort.partition must be a string or null when provided.',
      'invalid_provider_sort',
      'provider.sort.partition',
    )
  }

  return { ok: true }
}

function validateProviderMaxPrice(input: unknown): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      'provider.max_price must be an object when provided.',
      'invalid_provider_max_price',
      'provider.max_price',
    )
  }

  const maxPrice = input as Record<string, unknown>

  for (const key of [
    'prompt',
    'completion',
    'request',
    'image',
    'audio',
    'input_per_million_usd',
    'output_per_million_usd',
  ]) {
    const value = maxPrice[key]

    if (typeof value === 'undefined' || value === null) {
      continue
    }

    if (!isNonNegativeBigNumber(value)) {
      return invalidRequest(
        `provider.max_price.${key} must be a non-negative number or numeric string.`,
        'invalid_provider_max_price',
        `provider.max_price.${key}`,
      )
    }
  }

  return { ok: true }
}

function isNonNegativeBigNumber(input: unknown) {
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0
  }

  // OpenRouter publishes price limits as a "big number" string in OpenAPI.
  // Accept compact decimal strings at the boundary, then normalize/rank inside
  // routing policy without losing precision for high-value caps.
  if (typeof input !== 'string') {
    return false
  }

  const value = input.trim()

  return (
    /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) &&
    Number.isFinite(Number(value)) &&
    Number(value) >= 0
  )
}

function validateProviderPreference(
  input: unknown,
  param: string,
): ValidationResult {
  if (typeof input === 'undefined' || input === null) {
    return { ok: true }
  }

  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0
      ? { ok: true }
      : invalidRequest(
          `${param} must be a non-negative number.`,
          'invalid_provider_preference',
          param,
        )
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return invalidRequest(
      `${param} must be a non-negative number or percentile object.`,
      'invalid_provider_preference',
      param,
    )
  }

  const entries = Object.entries(input as Record<string, unknown>)
  const allowed = new Set(['p50', 'p75', 'p90', 'p99'])

  if (entries.length === 0) {
    return invalidRequest(
      `${param} percentile object must include at least one cutoff.`,
      'invalid_provider_preference',
      param,
    )
  }

  for (const [key, value] of entries) {
    if (!allowed.has(key)) {
      return invalidRequest(
        `${param} supports p50, p75, p90, and p99 only.`,
        'invalid_provider_preference',
        `${param}.${key}`,
      )
    }

    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return invalidRequest(
        `${param}.${key} must be a non-negative number.`,
        'invalid_provider_preference',
        `${param}.${key}`,
      )
    }
  }

  return { ok: true }
}

function validateUnsupportedOpenRouterControls(
  body: Record<string, unknown>,
): ValidationResult {
  const unsupported = [
    {
      enabled:
        typeof body.transforms !== 'undefined' &&
        body.transforms !== null &&
        !(Array.isArray(body.transforms) && body.transforms.length === 0),
      message:
        'transforms is not part of the current OpenRouter ChatRequest contract. Use provider routing, plugins, or gateway presets instead.',
      param: 'transforms',
    },
  ]

  const firstUnsupported = unsupported.find((item) => item.enabled)

  if (!firstUnsupported) {
    return { ok: true }
  }

  return invalidRequest(
    firstUnsupported.message,
    'unsupported_openrouter_parameter',
    firstUnsupported.param,
  )
}

function validatePlugins(input: unknown): ValidationResult {
  if (typeof input === 'undefined') {
    return { ok: true }
  }

  if (!Array.isArray(input)) {
    return invalidRequest(
      'plugins must be an array when provided.',
      'invalid_plugins',
      'plugins',
    )
  }

  const invalidIndex = input.findIndex(
    (plugin) => !plugin || typeof plugin !== 'object' || Array.isArray(plugin),
  )

  if (invalidIndex >= 0) {
    return invalidRequest(
      'plugins entries must be objects.',
      'invalid_plugins',
      `plugins.${invalidIndex}`,
    )
  }

  const unsupportedIndex = input.findIndex((plugin) => {
    const id = (plugin as Record<string, unknown>).id

    if (typeof id !== 'string' || !OPENROUTER_PLUGIN_IDS.has(id)) {
      return true
    }

    // Only auto-router is implemented on this gateway.
    return id !== 'auto-router'
  })

  if (unsupportedIndex >= 0) {
    const id = (input[unsupportedIndex] as Record<string, unknown>).id
    const isKnown = typeof id === 'string' && OPENROUTER_PLUGIN_IDS.has(id)

    return invalidRequest(
      isKnown
        ? `The "${id}" plugin is not available on this gateway yet. Use auto-router or a model/provider feature instead.`
        : 'plugins entries must use a supported OpenRouter plugin id.',
      'unsupported_openrouter_parameter',
      `plugins.${unsupportedIndex}.id`,
    )
  }

  return { ok: true }
}

function invalidRequest(message: string, code: string, param: string): ValidationResult {
  // Match the OpenAI/OpenRouter error envelope closely enough that SDK callers
  // can surface request-shape problems before any provider request is made.
  return {
    ok: false,
    response: Response.json(
      createOpenAIErrorBody({
        code,
        message,
        param,
        type: 'invalid_request_error',
      }),
      { status: 400 },
    ),
  }
}
