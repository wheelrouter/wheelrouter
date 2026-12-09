import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOpenAIChatCompletion, createOpenAIEmbedding, createOpenAIResponse } from '#/lib/ai/providers/openai.server'
import { executeProviderByokAttempts } from '#/lib/ai/provider-byok-attempts.server'

afterEach(() => vi.unstubAllEnvs())

async function withProvider(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
  run: () => Promise<void>,
) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing fixture address')
  vi.stubEnv('OPENAI_BASE_URL', `http://127.0.0.1:${address.port}/v1`)
  vi.stubEnv('OPENAI_MAX_ATTEMPTS', '3')
  vi.stubEnv('HTTP_PROXY', '')
  vi.stubEnv('HTTPS_PROXY', '')
  try {
    await run()
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

describe('provider dispatch boundary over loopback HTTP', () => {
  it.each([
    ['chat/completions', createOpenAIChatCompletion],
    ['embeddings', createOpenAIEmbedding],
    ['responses', createOpenAIResponse],
  ] as const)('%s returns the first 503 without dispatching an untracked retry', async (path, execute) => {
    const paths: string[] = []
    await withProvider((request, response) => {
      paths.push(request.url ?? '')
      response.writeHead(paths.length === 1 ? 503 : 200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(paths.length === 1 ? { error: { message: 'busy' } } : { id: 'untracked-retry' }))
    }, async () => {
      const beforeAttempt = vi.fn(async () => {})
      const result = await executeProviderByokAttempts({ credentials: [], beforeAttempt,
        execute: () => execute({ model: 'fixture' }, { apiKeyOverride: 'fixture-key' }),
      })
      expect(paths).toEqual([`/v1/${path}`])
      expect(beforeAttempt).toHaveBeenCalledTimes(1)
      expect(result.response.status).toBe(503)
      expect(result.attempts).toMatchObject([{ status: 503, providerAttempts: 1 }])
    })
  })

  it('observes revoked authorization after a connection drops with the request already received', async () => {
    let received = 0
    let revoked = false
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await withProvider((request) => {
        received += 1
        revoked = true
        request.socket.destroy()
      }, async () => {
        const beforeAttempt = vi.fn(async () => {
          if (revoked) throw new Error('authorization revoked')
        })
        await expect(executeProviderByokAttempts({
          credentials: [{ id: 'fixture-byok', apiKey: 'fixture-key', isFallback: false, label: 'fixture', sortOrder: 0 }],
          beforeAttempt,
          execute: () => createOpenAIChatCompletion({ model: 'fixture' }, { apiKeyOverride: 'fixture-key' }),
        })).rejects.toThrow('authorization revoked')
        expect(beforeAttempt).toHaveBeenCalledTimes(2)
        expect(received).toBe(1)
      })
    } finally {
      log.mockRestore()
    }
  })
})
