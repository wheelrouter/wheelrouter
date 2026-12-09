import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Credential storage is the external database boundary; provider HTTP remains real.
const store = vi.hoisted(() => ({ catalog: vi.fn(), route: vi.fn() }))
vi.mock('#/lib/byok.server', () => ({
  findByokCatalogCredentials: store.catalog,
  findByokCredentialsForRoute: store.route,
}))
import {
  calculateEmbeddingCosts,
  executeEmbeddingForModel,
  findCallableEmbeddingModel,
  validateEmbeddingParameters,
  validateEmbeddingRequest,
} from './embedding-runtime.server'
import {
  resetOpenRouterRuntimeModelCatalogCache,
  toOpenRouterByokGatewayModel,
} from './runtime-model-sources/openrouter.server'
import { readOpenRouterDiscoveryModels } from '#/lib/openrouter-discovery-catalog'

const id = 'vendor/embed-exact:v2'
const context = {
  userId: 'user_fixture',
  workspaceId: 'workspace_fixture',
  apiKeyHash: 'key_hash',
}
const credential = {
  id: 'credential_fixture',
  apiKey: 'fixture-only-key',
  isFallback: false,
  label: 'fixture',
  sortOrder: 0,
  allowedModels: [id],
}
const row = {
  id,
  name: id,
  context_length: 8192,
  canonical_slug: id,
  created: 1_784_000_000,
  description: '',
  links: { details: `/models/${id}` },
  architecture: {
    input_modalities: ['text'],
    output_modalities: ['embeddings'],
    modality: 'text->embeddings',
    tokenizer: 'Other',
  },
  pricing: { prompt: '0.0000002' },
  supported_parameters: ['dimensions', 'encoding_format'],
}
const model = () =>
  toOpenRouterByokGatewayModel(
    readOpenRouterDiscoveryModels({ data: [row] })[0],
  )!
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  resetOpenRouterRuntimeModelCatalogCache()
})

describe('callable embedding execution', () => {
  it('resolves only the exact scoped ID and denies revoked or unrelated credentials even with cached catalog data', async () => {
    store.catalog.mockImplementation(async (scope) =>
      scope.userId === context.userId &&
      scope.workspaceId === context.workspaceId
        ? [credential]
        : [],
    )
    vi.stubGlobal('fetch', async () => Response.json({ data: [row] }))
    expect(await findCallableEmbeddingModel(id, context)).toMatchObject({
      id,
      provider: 'openrouter',
      billingMode: 'external_byok',
    })
    expect(
      await findCallableEmbeddingModel('embed-exact:v2', context),
    ).toBeNull()
    expect(
      await findCallableEmbeddingModel(id, { ...context, workspaceId: null }),
    ).toBeNull()
    expect(
      await findCallableEmbeddingModel(id, { ...context, userId: 'unrelated' }),
    ).toBeNull()
    store.catalog.mockImplementation(async (scope) =>
      scope.userId === context.userId && scope.workspaceId === null
        ? [{ ...credential, id: 'personal_credential' }]
        : [],
    )
    expect(
      await findCallableEmbeddingModel(id, { ...context, workspaceId: null }),
    ).toMatchObject({ id, provider: 'openrouter' })
    expect(await findCallableEmbeddingModel(id, context)).toBeNull()
    store.catalog.mockResolvedValue([])
    expect(await findCallableEmbeddingModel(id, context)).toBeNull()
  })
  it.each(['float', 'base64'])(
    'sends exact ID, batch, dimensions and %s encoding to BYOK and bills tokens once for the batch',
    async (encoding) => {
      let received: unknown
      const server = createServer(async (request, response) => {
        let body = ''
        for await (const chunk of request) body += chunk.toString()
        received = {
          path: request.url,
          authorization: request.headers.authorization,
          body: JSON.parse(body),
        }
        response.setHeader('content-type', 'application/json')
        response.end(
          JSON.stringify({
            data: [
              { index: 0, embedding: [0.2, 0.4] },
              { index: 1, embedding: [0.1, 0.9] },
            ],
            model: id,
            usage: { prompt_tokens: 500, total_tokens: 500 },
          }),
        )
      })
      await new Promise<void>((resolve) =>
        server.listen(0, '127.0.0.1', resolve),
      )
      const address = server.address()
      if (!address || typeof address === 'string')
        throw new Error('Missing fixture address')
      vi.stubEnv(
        'OPENROUTER_BASE_URL',
        `http://127.0.0.1:${address.port}/api/v1`,
      )
      store.route.mockResolvedValue([credential])
      const body = {
        model: id,
        input: ['first', 'second'],
        dimensions: 2,
        encoding_format: encoding,
      }
      try {
        expect(validateEmbeddingRequest(body)).not.toBeInstanceOf(Response)
        expect(validateEmbeddingParameters(body, model())).toBeNull()
        const result = await executeEmbeddingForModel({
          body,
          model: model(),
          context,
        })
        const json = await result.response.json()
        expect(received).toEqual({
          path: '/api/v1/embeddings',
          authorization: 'Bearer fixture-only-key',
          body,
        })
        expect(json.data).toHaveLength(2)
        expect(result.attempts).toMatchObject([{ byok: true, status: 200 }])
        expect(
          calculateEmbeddingCosts({
            model: model(),
            promptTokens: json.usage.prompt_tokens,
            isByok: true,
          }),
        ).toEqual({ upstreamCostMicroUsd: 100, platformChargeMicroUsd: 0 })
        expect(
          calculateEmbeddingCosts({
            model: model(),
            promptTokens: 500,
            isByok: false,
          }),
        ).toEqual({ upstreamCostMicroUsd: 100, platformChargeMicroUsd: 100 })
      } finally {
        server.closeAllConnections()
        await new Promise<void>((resolve) => server.close(() => resolve()))
      }
    },
  )
  it('refuses dispatch after credential revocation instead of trying shared provider capacity', async () => {
    store.route.mockResolvedValue([])
    vi.stubEnv('OPENROUTER_API_KEY', 'must-not-use-platform-key')
    vi.stubEnv('OPENAI_API_KEY', 'must-not-use-platform-key')
    const result = await executeEmbeddingForModel({
      model: model(),
      body: { model: id, input: 'hello' },
      context,
    })
    expect(result.response.status).toBe(403)
    expect(await result.response.json()).toMatchObject({
      error: { code: 'openrouter_byok_required' },
    })
    expect(result.attempts).toEqual([])
    expect(store.route).toHaveBeenCalledWith({
      ...context,
      modelId: id,
      provider: 'openrouter',
    })
  })
  it('exhausts scoped BYOK credentials on provider errors without using any shared key', async () => {
    const keys: Array<string | undefined> = []
    const server = createServer((request, response) => {
      keys.push(request.headers.authorization)
      response.writeHead(403, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify({
          error: { message: 'Forbidden', type: 'permission_error' },
        }),
      )
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing fixture address')
    vi.stubEnv('OPENROUTER_BASE_URL', `http://127.0.0.1:${address.port}/api/v1`)
    vi.stubEnv('OPENROUTER_API_KEY', 'forbidden-platform-key')
    store.route.mockResolvedValue([
      credential,
      {
        ...credential,
        id: 'fallback',
        apiKey: 'fallback-byok',
        isFallback: true,
      },
    ])
    try {
      const result = await executeEmbeddingForModel({
        body: { model: id, input: 'hello' },
        model: model(),
        context,
      })
      expect(keys).toEqual(['Bearer fixture-only-key', 'Bearer fallback-byok'])
      expect(result.response.status).toBe(403)
      expect(result.attempts).toMatchObject([
        { byok: true, status: 403 },
        { byok: true, status: 403 },
      ])
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
  it('propagates cancellation and does not advance to another BYOK credential', async () => {
    const keys: Array<string | undefined> = []
    const controller = new AbortController()
    const server = createServer((request) => {
      keys.push(request.headers.authorization)
      controller.abort()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing fixture address')
    vi.stubEnv('OPENROUTER_BASE_URL', `http://127.0.0.1:${address.port}/api/v1`)
    store.route.mockResolvedValue([
      credential,
      {
        ...credential,
        id: 'fallback',
        apiKey: 'fallback-byok',
        isFallback: true,
      },
    ])
    try {
      const result = await executeEmbeddingForModel({
        body: { model: id, input: 'hello' },
        model: model(),
        context,
        signal: controller.signal,
      })
      expect(keys).toEqual(['Bearer fixture-only-key'])
      expect(result.response.status).toBe(499)
      expect(await result.response.json()).toMatchObject({
        error: { code: 'request_cancelled' },
      })
      expect(result.attempts).toMatchObject([{ byok: true, status: 499 }])
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
  it.each([
    { input: [] },
    { input: [''] },
    { input: ['ok', 1] },
    { input: [1, 2] },
    { input: 'ok', dimensions: 0 },
    { input: 'ok', dimensions: 1.5 },
    { input: 'ok', encoding_format: 'hex' },
    { input: 'ok', stream: true },
  ])(
    'rejects invalid or unsupported request shapes before dispatch: %j',
    async (body) => {
      expect(validateEmbeddingRequest({ model: id, ...body })).toBeInstanceOf(
        Response,
      )
    },
  )
  it.each(['dimensions', 'encoding_format'])(
    'rejects unadvertised optional capability %s',
    async (parameter) => {
      const result = validateEmbeddingParameters(
        {
          model: id,
          input: 'ok',
          [parameter]: parameter === 'dimensions' ? 2 : 'base64',
        },
        { ...model(), supportedParameters: [] },
      )
      expect(result?.status).toBe(400)
      expect(await result?.json()).toMatchObject({
        error: { param: parameter, code: 'unsupported_parameter' },
      })
    },
  )
})
