export const OBSERVABILITY_DELIVERY_MAX_ATTEMPTS = 3

const retryableNetworkCodes = new Set([
  'ABORT_ERR',
  'DNS_LOOKUP_FAILED',
  'EAI_AGAIN',
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETDOWN',
  'ENETUNREACH',
  'EPIPE',
  'ERR_NETWORK',
  'ETIMEDOUT',
  'NETWORK_ERROR',
  'REQUEST_ABORTED',
  'TRANSPORT_FAILED',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
])

const nonRetryableSafetyCodes = new Set([
  'ERR_INVALID_URL',
  'DNS_REJECTED',
  'INVALID_URL',
  'INVALID_WEBHOOK_URL',
  'OBSERVABILITY_WEBHOOK_INVALID_URL',
  'PRIVATE_ADDRESS',
  'PUBLIC_ADDRESS_REQUIRED',
  'SSRF_REJECTED',
  'UNSAFE_WEBHOOK_URL',
  'URL_REJECTED',
  'URL_VALIDATION_REJECTED',
  'WEBHOOK_INVALID_URL',
  'WEBHOOK_PRIVATE_ADDRESS',
  'WEBHOOK_SSRF_REJECTED',
  'WEBHOOK_URL_REJECTED',
])

/** Returns the bounded delay after an unsuccessful completed attempt. */
export function observabilityRetryDelayMs(completedAttempts: number): number | null {
  if (completedAttempts === 1) return 100
  if (completedAttempts === 2) return 500
  return null
}

/**
 * Classifies only stable error fields. Error messages are deliberately ignored
 * because webhook transport messages may contain destination details.
 */
export function isRetryableObservabilityDeliveryError(error: unknown): boolean {
  return classifyRetryableError(error, new Set(), 0)
}

function classifyRetryableError(
  error: unknown,
  seen: Set<object>,
  depth: number,
): boolean {
  if (typeof error !== 'object' || error === null || depth > 3 || seen.has(error)) {
    return false
  }
  seen.add(error)

  const record = error as Record<string, unknown>
  const code = normalizedCode(record.code)
  if (code && nonRetryableSafetyCodes.has(code)) return false

  const name = typeof record.name === 'string' ? record.name : ''
  if (name === 'AbortError' || name === 'TimeoutError' || name === 'NetworkError') {
    return true
  }

  const status = httpStatus(record.status) ?? httpStatus(record.statusCode)
  if (status !== null) return isRetryableHttpStatus(status)

  if (code && retryableNetworkCodes.has(code)) return true

  return 'cause' in record
    ? classifyRetryableError(record.cause, seen, depth + 1)
    : false
}

function normalizedCode(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0
    ? value.toUpperCase()
    : null
}

function httpStatus(value: unknown): number | null {
  const status = typeof value === 'number' && Number.isInteger(value)
    ? value
    : typeof value === 'string' && /^\d{3}$/.test(value)
      ? Number(value)
      : null
  if (status !== null && status >= 100 && status <= 599) return status
  return null
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599)
}
