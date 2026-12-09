import { createHmac, timingSafeEqual } from 'node:crypto'

export const OBSERVABILITY_WEBHOOK_TIMESTAMP_HEADER =
  'x-ai-gateway-timestamp' as const
export const OBSERVABILITY_WEBHOOK_SIGNATURE_HEADER =
  'x-ai-gateway-signature' as const

export type ObservabilityWebhookSignatureHeaders = Readonly<{
  'x-ai-gateway-timestamp': string
  'x-ai-gateway-signature': string
}>

function assertSigningInput(
  body: string,
  secret: string,
  timestamp: number,
): void {
  if (typeof body !== 'string') {
    throw new TypeError('Webhook body must be a string')
  }

  if (typeof secret !== 'string' || secret.length === 0) {
    throw new TypeError('Webhook signing secret must be a non-empty string')
  }

  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new TypeError(
      'Webhook timestamp must be a non-negative safe integer',
    )
  }
}

function computeSignature(
  body: string,
  secret: string,
  timestamp: number,
): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex')
}

export function signObservabilityWebhook(
  body: string,
  secret: string,
  timestamp: number,
): ObservabilityWebhookSignatureHeaders {
  assertSigningInput(body, secret, timestamp)

  return {
    [OBSERVABILITY_WEBHOOK_TIMESTAMP_HEADER]: String(timestamp),
    [OBSERVABILITY_WEBHOOK_SIGNATURE_HEADER]:
      `v1=${computeSignature(body, secret, timestamp)}`,
  }
}

export function verifyObservabilityWebhookSignature(
  body: string,
  secret: string,
  timestamp: number,
  signature: string,
): boolean {
  assertSigningInput(body, secret, timestamp)

  if (typeof signature !== 'string' || !/^v1=[0-9a-f]{64}$/.test(signature)) {
    return false
  }

  const expected = Buffer.from(
    `v1=${computeSignature(body, secret, timestamp)}`,
    'utf8',
  )
  const presented = Buffer.from(signature, 'utf8')

  return timingSafeEqual(presented, expected)
}
