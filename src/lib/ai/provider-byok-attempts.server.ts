export type ProviderByokCredential = {
  apiKey: string
  id: string
  isFallback: boolean
  label: string
  sortOrder: number
}

export async function executeProviderByokAttempts<
  TCredential extends ProviderByokCredential,
>(input: {
  credentials: Array<TCredential>
  beforeAttempt?: (input: {
    attemptIndex: number
    credential: TCredential | null
  }) => Promise<void>
  execute: (credential: TCredential | null) => Promise<Response>
  signal?: AbortSignal
}) {
  const attempts = buildProviderByokAttempts(input.credentials)
  const trace: Array<{
    byok: boolean
    errorType?: string
    latencyMs: number
    providerAttempts?: number
    providerCode?: string
    retryAfterSeconds?: number
    serviceTier?: string
    source: 'fallback' | 'prioritized' | 'shared'
    status: number
    upstreamId?: string
  }> = []
  let result: {
    attempts: typeof trace
    credential: TCredential | null
    response: Response
  } | null = null

  for (const [attemptIndex, credential] of attempts.entries()) {
    await input.beforeAttempt?.({ attemptIndex, credential })
    const startedAt = Date.now()
    const response = await input.execute(credential)
    trace.push({
      byok: Boolean(credential),
      latencyMs: Math.max(0, Date.now() - startedAt),
      source: credential
        ? credential.isFallback
          ? 'fallback'
          : 'prioritized'
        : 'shared',
      status: response.status,
      ...readProviderAttemptResponseMetadata(response),
    })
    result = { attempts: trace, credential, response }

    if (response.ok || response.status === 499 || input.signal?.aborted) {
      return result
    }
  }

  return result!
}

function readProviderAttemptResponseMetadata(response: Response) {
  const errorType = readBoundedHeader(response, ['x-provider-error-type'], 100)
  const providerAttempts = readBoundedIntegerHeader(
    response,
    'x-provider-attempts',
    1,
    100,
  )
  const providerCode =
    response.status === 500
      ? null
      : readBoundedHeader(response, ['x-provider-code'], 100)
  const retryAfterSeconds = readBoundedIntegerHeader(
    response,
    'retry-after',
    0,
    86_400,
  )
  const serviceTier = readBoundedHeader(
    response,
    ['x-service-tier', 'openai-service-tier'],
    100,
  )
  const upstreamId = readBoundedHeader(response, [
    'x-request-id',
    'request-id',
    'openai-request-id',
    'x-groq-request-id',
  ])

  return {
    ...(errorType ? { errorType } : {}),
    ...(providerAttempts === null ? {} : { providerAttempts }),
    ...(providerCode ? { providerCode } : {}),
    ...(retryAfterSeconds === null ? {} : { retryAfterSeconds }),
    ...(serviceTier ? { serviceTier } : {}),
    ...(upstreamId ? { upstreamId } : {}),
  }
}

function readBoundedHeader(
  response: Response,
  names: Array<string>,
  maxLength = 200,
) {
  for (const name of names) {
    const value = response.headers.get(name)?.trim()
    if (value && value.length <= maxLength) {
      return value
    }
  }

  return null
}

function readBoundedIntegerHeader(
  response: Response,
  name: string,
  min: number,
  max: number,
) {
  const value = response.headers.get(name)?.trim()
  if (!value || !/^\d+$/.test(value)) {
    return null
  }

  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : null
}

export function buildProviderByokAttempts<
  TCredential extends { isFallback: boolean },
>(credentials: Array<TCredential>): Array<TCredential | null> {
  const prioritized = credentials.filter((credential) => !credential.isFallback)
  const fallback = credentials.filter((credential) => credential.isFallback)

  return [...prioritized, null, ...fallback]
}
