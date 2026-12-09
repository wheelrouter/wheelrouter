import type {
  ModelCategory,
  ModelInputModality,
  ModelOutputModality,
  ModelSupportedParameter,
  ProviderId,
} from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'
import { openAIError } from '#/lib/openai-compatible'

const supportedCategories = new Set<ModelCategory>([
  'coding',
  'fast',
  'multimodal',
  'reasoning',
  'text',
])

const openRouterCategories = new Set([
  'programming',
  'roleplay',
  'marketing',
  'marketing/seo',
  'technology',
  'science',
  'translation',
  'legal',
  'finance',
  'health',
  'trivia',
  'academia',
])

const supportedOutputModalities = new Set<ModelOutputModality>([
  'audio',
  'embeddings',
  'image',
  'text',
])

const supportedInputModalities = new Set<ModelInputModality>([
  'file',
  'image',
  'text',
])

const supportedParameters = new Set<ModelSupportedParameter>([
  'frequency_penalty',
  'logit_bias',
  'logprobs',
  'max_completion_tokens',
  'max_tokens',
  'min_p',
  'parallel_tool_calls',
  'presence_penalty',
  'prediction',
  'reasoning',
  'response_format',
  'repetition_penalty',
  'seed',
  'service_tier',
  'stop',
  'stream',
  'stream_options',
  'structured_outputs',
  'temperature',
  'tool_choice',
  'tools',
  'top_a',
  'top_k',
  'top_logprobs',
  'top_p',
  'verbosity',
])

const supportedProviders = new Set(
  gatewayProviders.map((provider) => provider.id),
) as Set<ProviderId>

export function readModelCatalogFilter(request: Request) {
  const url = new URL(request.url)
  const accept = request.headers.get('accept')?.toLowerCase() ?? ''
  const rawCategories = url.searchParams.get('category')
  const rawInputModalities = url.searchParams.get('input_modalities')
  const rawOutputModalities = url.searchParams.get('output_modalities')
  const rawProviders = url.searchParams.get('provider')
  const rawOpenRouterProviders = url.searchParams.get('providers')
  const rawSupportedParameters = url.searchParams.get('supported_parameters')
  const rawMaxPrice = url.searchParams.get('max_price')
  const maxInputPricePerMillionUsd = readOptionalNonNegativeNumber(
    url.searchParams.get('max_input_price') ?? rawMaxPrice,
    'max_input_price',
  )
  const maxOutputPricePerMillionUsd = readOptionalNonNegativeNumber(
    url.searchParams.get('max_output_price') ?? rawMaxPrice,
    'max_output_price',
  )
  const minPricePerMillionUsd = readOptionalNonNegativeNumber(
    url.searchParams.get('min_price'),
    'min_price',
  )
  const minContextWindow = readOptionalPositiveInteger(
    url.searchParams.get('min_context') ?? url.searchParams.get('context'),
    'min_context',
  )
  const query = readSearchQuery(url.searchParams)
  const categories = parseCsvParam(rawCategories)
  const inputModalities = parseCsvParam(rawInputModalities)
  const outputModalities = parseCsvParam(rawOutputModalities)
  const providers = parseCsvParam(rawProviders)
  const openRouterProviders = parseCsvParam(rawOpenRouterProviders)
  const supportedParameterValues = parseCsvParam(rawSupportedParameters)
  const unsupportedCategories = categories.filter(
    (value) =>
      !supportedCategories.has(value as ModelCategory) &&
      !openRouterCategories.has(value),
  )

  if (unsupportedCategories.length > 0) {
    return openAIError(
      `Unsupported category value: ${unsupportedCategories.join(', ')}.`,
      400,
      'invalid_category',
      'invalid_request_error',
      'category',
    )
  }

  const unsupportedInputModalities = inputModalities.filter(
    (value) =>
      value !== 'all' &&
      value !== 'audio' &&
      !supportedInputModalities.has(value as ModelInputModality),
  )

  if (unsupportedInputModalities.length > 0) {
    return openAIError(
      `Unsupported input_modalities value: ${unsupportedInputModalities.join(', ')}.`,
      400,
      'invalid_input_modalities',
      'invalid_request_error',
      'input_modalities',
    )
  }

  const unsupportedOutputModalities = outputModalities.filter(
    (value) =>
      value !== 'all' &&
      !supportedOutputModalities.has(value as ModelOutputModality),
  )

  if (unsupportedOutputModalities.length > 0) {
    return openAIError(
      `Unsupported output_modalities value: ${unsupportedOutputModalities.join(', ')}.`,
      400,
      'invalid_output_modalities',
      'invalid_request_error',
      'output_modalities',
    )
  }

  const unsupportedParameters = supportedParameterValues.filter(
    (value) => !supportedParameters.has(value as ModelSupportedParameter),
  )

  if (unsupportedParameters.length > 0) {
    return openAIError(
      `Unsupported supported_parameters value: ${unsupportedParameters.join(', ')}.`,
      400,
      'invalid_supported_parameters',
      'invalid_request_error',
      'supported_parameters',
    )
  }

  const unsupportedProviders = providers.filter(
    (value) => !supportedProviders.has(value as ProviderId),
  )

  if (unsupportedProviders.length > 0) {
    return openAIError(
      `Unsupported provider value: ${unsupportedProviders.join(', ')}.`,
      400,
      'invalid_provider',
      'invalid_request_error',
      'provider',
    )
  }

  if (maxInputPricePerMillionUsd instanceof Response) {
    return maxInputPricePerMillionUsd
  }

  if (maxOutputPricePerMillionUsd instanceof Response) {
    return maxOutputPricePerMillionUsd
  }

  if (minPricePerMillionUsd instanceof Response) {
    return minPricePerMillionUsd
  }

  if (minContextWindow instanceof Response) {
    return minContextWindow
  }

  // Keep OpenRouter-compatible query parsing at the HTTP boundary. The model
  // registry receives typed filters only, which makes it reusable for docs,
  // smoke tests, and future OpenAPI generation without depending on Request.
  // RSS can be requested either by query param or by HTTP content negotiation.
  const gatewayCategories = categories.filter((value) =>
    supportedCategories.has(value as ModelCategory),
  )
  const gatewayInputModalities = inputModalities.filter((value) =>
    supportedInputModalities.has(value as ModelInputModality),
  )
  const gatewayProviders = Array.from(
    new Set([...providers, ...openRouterProviders]),
  ).filter((value) => supportedProviders.has(value as ProviderId))

  return {
    categories: Array.from(new Set(gatewayCategories)) as Array<ModelCategory>,
    inputModalities:
      gatewayInputModalities.length === 0 || inputModalities.includes('all')
        ? undefined
        : (Array.from(new Set(gatewayInputModalities)) as Array<ModelInputModality>),
    maxInputPricePerMillionUsd,
    maxOutputPricePerMillionUsd,
    minContextWindow,
    outputModalities:
      outputModalities.length === 0 || outputModalities.includes('all')
        ? undefined
        : (Array.from(new Set(outputModalities)) as Array<ModelOutputModality>),
    supportedParameters: Array.from(
      new Set(supportedParameterValues),
    ) as Array<ModelSupportedParameter>,
    providers: gatewayProviders as Array<ProviderId>,
    query,
    useRss:
      readBooleanParam(url.searchParams.get('use_rss')) ||
      accept.includes('application/rss+xml'),
    useRssChatLinks: readBooleanParam(url.searchParams.get('use_rss_chat_links')),
  }
}

function readBooleanParam(input: string | null) {
  return input === 'true' || input === '1'
}

function readSearchQuery(searchParams: URLSearchParams) {
  const query = (searchParams.get('q') ?? searchParams.get('search'))?.trim()

  return query ? query.slice(0, 120) : undefined
}

function readOptionalNonNegativeNumber(value: string | null, param: string) {
  if (value === null || value.trim() === '') {
    return undefined
  }

  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    return openAIError(
      `${param} must be a non-negative number.`,
      400,
      `invalid_${param}`,
      'invalid_request_error',
      param,
    )
  }

  return parsed
}

function readOptionalPositiveInteger(value: string | null, param: string) {
  if (value === null || value.trim() === '') {
    return undefined
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return openAIError(
      `${param} must be a positive integer.`,
      400,
      `invalid_${param}`,
      'invalid_request_error',
      param,
    )
  }

  return parsed
}

function parseCsvParam(value: string | null) {
  return (
    value
      ?.split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean) ?? []
  )
}
