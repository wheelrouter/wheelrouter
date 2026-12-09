import { resolve4, resolve6 } from 'node:dns/promises'

export type WorkerWebhookAddress = { address: string; family: 4 | 6 }
type WorkerSocket = {
  opened: Promise<unknown>
  closed: Promise<unknown>
  readable: ReadableStream<Uint8Array>
  writable: WritableStream<Uint8Array>
  close(): Promise<void>
}
export type WorkerConnect = (
  address: { hostname: string; port: number },
  options: { secureTransport: 'on' },
) => WorkerSocket

export async function resolveWorkerWebhookAddresses(
  hostname: string,
  resolvers: { resolve4: (name: string) => Promise<string[]>; resolve6: (name: string) => Promise<string[]> } = { resolve4, resolve6 },
): Promise<WorkerWebhookAddress[]> {
  const results = await Promise.allSettled([resolvers.resolve4(hostname), resolvers.resolve6(hostname)])
  const addresses: WorkerWebhookAddress[] = []
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') {
      addresses.push(...result.value.map((address) => ({ address, family: index === 0 ? 4 as const : 6 as const })))
    } else {
      const code = typeof result.reason === 'object' && result.reason !== null
        ? result.reason.code : undefined
      // IPv4-only/IPv6-only domains are valid; a failed resolver is not proof
      // that all destination addresses satisfy the public-address policy.
      if (code !== 'ENODATA' && code !== 'ENOTFOUND') throw new Error('Webhook DNS resolution failed.')
    }
  }
  return addresses
}

async function loadWorkerConnect(): Promise<WorkerConnect> {
  // This builtin exists only inside Workers. A variable import leaves it
  // external in the Node build; this branch is selected by explicit context.
  const moduleName = 'cloudflare:sockets'
  const sockets = await import(/* @vite-ignore */ moduleName) as { connect: WorkerConnect }
  return sockets.connect
}

const MAX_RESPONSE_HEADERS = 16_384
const encoder = new TextEncoder()

/**
 * Called after public A/AAAA validation. Workers connect using the original
 * hostname so native TLS verifies its certificate. Unlike Node, this does not
 * pin DNS: Cloudflare's socket proxy rejects private/localhost destinations at
 * connection time, protecting against rebinding after our DNS check.
 * https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/
 * Cloudflare IP destinations are also unsupported by that platform policy.
 */
export async function postWorkerWebhookToPublicHost(
  url: URL,
  _address: WorkerWebhookAddress,
  headers: Record<string, string>,
  body: string,
  signal: AbortSignal,
  connectOverride?: WorkerConnect,
): Promise<number> {
  const requestBytes = serializeWebhookRequest(url, headers, body)
  signal.throwIfAborted()
  const connect = connectOverride ?? await loadWorkerConnect()
  signal.throwIfAborted()
  let socket: WorkerSocket | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined
  let rejectAbort: ((reason: Error) => void) | undefined
  const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject })
  // Keep a handler attached even if abort happens before the first race.
  void aborted.catch(() => undefined)
  const abort = () => {
    rejectAbort?.(new Error('Webhook request aborted.'))
    void socket?.close().catch(() => undefined)
  }
  signal.addEventListener('abort', abort, { once: true })
  try {
    if (signal.aborted) abort()
    signal.throwIfAborted()
    socket = connect({ hostname: url.hostname.replace(/^\[|\]$/g, ''), port: 443 }, { secureTransport: 'on' })
    void socket.closed.catch(() => undefined)
    await Promise.race([socket.opened, aborted])
    signal.throwIfAborted()
    writer = socket.writable.getWriter()
    await Promise.race([writer.write(requestBytes), aborted])
    reader = socket.readable.getReader()
    let buffered = new Uint8Array(0)
    for (;;) {
      const chunk = await Promise.race([reader.read(), aborted])
      if (chunk.done) throw new Error('Webhook response ended before complete headers.')
      const combined = new Uint8Array(buffered.length + Math.min(chunk.value.length, MAX_RESPONSE_HEADERS + 1))
      combined.set(buffered)
      combined.set(chunk.value.subarray(0, MAX_RESPONSE_HEADERS + 1), buffered.length)
      const headerEnd = findHeaderEnd(combined)
      if (headerEnd !== -1) {
        if (headerEnd > MAX_RESPONSE_HEADERS) throw new Error('Webhook response headers exceeded the limit.')
        const headerText = new TextDecoder('ascii', { fatal: true }).decode(combined.subarray(0, headerEnd))
        const match = /^HTTP\/1\.[01] ([1-5][0-9]{2})(?: [^\r\n]*)?\r\n/.exec(`${headerText}\r\n`)
        if (!match) throw new Error('Invalid webhook HTTP status.')
        // Informational or redirect replies are rejected by the outer layer;
        // following another response/URL could evade this bounded exchange.
        return Number(match[1])
      }
      if (combined.length > MAX_RESPONSE_HEADERS) throw new Error('Webhook response headers exceeded the limit.')
      buffered = combined
    }
  } finally {
    signal.removeEventListener('abort', abort)
    reader?.releaseLock()
    writer?.releaseLock()
    await socket?.close().catch(() => undefined)
  }
}

function findHeaderEnd(bytes: Uint8Array): number {
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) return i + 4
  }
  return -1
}

export function serializeWebhookRequest(url: URL, headers: Record<string, string>, body: string): Uint8Array {
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || url.username || url.password) {
    throw new Error('Webhook requires HTTPS port 443 without URL credentials.')
  }
  const lines = [`POST ${url.pathname || '/'}${url.search} HTTP/1.1`, `Host: ${url.host}`]
  for (const [name, value] of Object.entries(headers)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || /[\x00-\x1f\x7f]/.test(value)) {
      throw new Error('Invalid webhook HTTP header.')
    }
    if (/^(host|connection|content-length|transfer-encoding|upgrade|proxy-.*|te|trailer|expect)$/i.test(name)) continue
    lines.push(`${name}: ${value}`)
  }
  lines.push(`Content-Length: ${encoder.encode(body).length}`, 'Connection: close', '', body)
  return encoder.encode(lines.join('\r\n'))
}
