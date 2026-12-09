import { authenticateInferenceApiRequest, openAIError } from '#/lib/openai-compatible'

type RerankRequestBody = {
  documents?: unknown
  model?: unknown
  provider?: unknown
  query?: unknown
  top_n?: unknown
}

export async function handleRerankApiPost(request: Request) {
  const authResult = await authenticateInferenceApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return openAIError('Request body must be valid JSON.', 400, 'invalid_json')
  }

  const validation = validateRerankRequestBody(body)

  if (validation instanceof Response) {
    return validation
  }

  return openAIError(
    'Rerank API is part of the OpenRouter-compatible API surface, but this gateway has not certified a production rerank adapter, pricing, and usage ledger yet.',
    501,
    'unsupported_openrouter_endpoint',
    'invalid_request_error',
  )
}

export function validateRerankRequestBodyForTest(body: unknown) {
  return validateRerankRequestBody(body)
}

function validateRerankRequestBody(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return openAIError('Request body must be a JSON object.', 400, 'invalid_body')
  }

  const input = body as RerankRequestBody

  if (!isNonEmptyString(input.model)) {
    return openAIError(
      'model is required.',
      400,
      'missing_model',
      'invalid_request_error',
      'model',
    )
  }

  if (!isNonEmptyString(input.query)) {
    return openAIError(
      'query is required.',
      400,
      'missing_query',
      'invalid_request_error',
      'query',
    )
  }

  if (!Array.isArray(input.documents) || input.documents.length === 0) {
    return openAIError(
      'documents must be a non-empty array of strings.',
      400,
      'invalid_documents',
      'invalid_request_error',
      'documents',
    )
  }

  const invalidDocumentIndex = input.documents.findIndex(
    (document) => !isNonEmptyString(document),
  )

  if (invalidDocumentIndex !== -1) {
    return openAIError(
      'documents must contain only non-empty strings.',
      400,
      'invalid_document',
      'invalid_request_error',
      `documents.${invalidDocumentIndex}`,
    )
  }

  if (input.top_n !== undefined && !isPositiveInteger(input.top_n)) {
    return openAIError(
      'top_n must be a positive integer.',
      400,
      'invalid_top_n',
      'invalid_request_error',
      'top_n',
    )
  }

  if (
    typeof input.top_n === 'number' &&
    input.top_n > input.documents.length
  ) {
    return openAIError(
      'top_n cannot be greater than the number of documents.',
      400,
      'invalid_top_n',
      'invalid_request_error',
      'top_n',
    )
  }

  if (
    input.provider !== undefined &&
    (!input.provider ||
      typeof input.provider !== 'object' ||
      Array.isArray(input.provider))
  ) {
    return openAIError(
      'provider must be an object when provided.',
      400,
      'invalid_provider',
      'invalid_request_error',
      'provider',
    )
  }

  return {
    documents: input.documents,
    model: input.model,
    provider: input.provider,
    query: input.query,
    top_n: input.top_n,
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}
