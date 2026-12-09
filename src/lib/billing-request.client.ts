export type BillingJsonResult<T> =
  | { data: T; ok: true }
  | { error: string | null; ok: false }

export async function requestBillingJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
  request: typeof fetch = fetch,
): Promise<BillingJsonResult<T>> {
  try {
    const response = await request(input, init)
    const payload: unknown = await response.json()

    if (!response.ok) {
      return { error: readBillingError(payload), ok: false }
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { error: null, ok: false }
    }

    // Successful Billing endpoints return typed JSON objects. Runtime shape
    // validation remains at each endpoint; this helper only protects the UI
    // from transport and JSON-decoding failures.
    return { data: payload as T, ok: true }
  } catch {
    return { error: null, ok: false }
  }
}

function readBillingError(payload: unknown) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null
  }

  const error = (payload as Record<string, unknown>).error
  if (typeof error === 'string') return error
  if (!error || typeof error !== 'object' || Array.isArray(error)) return null

  const message = (error as Record<string, unknown>).message
  return typeof message === 'string' ? message : null
}
