export type OpenAIErrorType =
  | 'api_error'
  | 'authentication_error'
  | 'billing_error'
  | 'invalid_request_error'
  | 'permission_error'
  | 'rate_limit_error'

export type OpenAIErrorBody = {
  error: {
    code: string
    message: string
    param: string | null
    type: OpenAIErrorType
  }
}

export function openAIError(
  message: string,
  status: number,
  code: string,
  type: OpenAIErrorType = 'invalid_request_error',
  param?: string | null,
) {
  return Response.json(
    createOpenAIErrorBody({
      code,
      message,
      param,
      type,
    }),
    { status },
  )
}

export function createOpenAIErrorBody(input: {
  code: string
  message: string
  param?: string | null
  type?: OpenAIErrorType
}): OpenAIErrorBody {
  // Keep the envelope intentionally boring and OpenAI-compatible. Client SDKs
  // and examples depend on this shape being stable across gateway modules.
  return {
    error: {
      code: input.code,
      message: input.message,
      param: input.param ?? null,
      type: input.type ?? 'invalid_request_error',
    },
  }
}

export function readBearerToken(request: Request) {
  const authorization = request.headers.get('authorization')

  if (!authorization?.startsWith('Bearer ')) {
    return null
  }

  return authorization.slice('Bearer '.length).trim()
}
