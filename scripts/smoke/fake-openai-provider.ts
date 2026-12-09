import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'

type JsonObject = Record<string, unknown>
type SafeRequestLogEntry = {
  credential_alias: string
  method: string
  model?: string
  path: string
}

const requestedPort = readPort(process.env.FAKE_OPENAI_PORT ?? process.argv[2])
const host = process.env.FAKE_OPENAI_HOST ?? '127.0.0.1'
const openRouterCredential =
  process.env.FAKE_OPENROUTER_API_KEY ?? 'fixture-openrouter-user-key'
const openRouterRuntimeModels = createOpenRouterRuntimeModels()
let catalogDispatches = 0
let chatCompletionDispatches = 0
let embeddingDispatches = 0
let responseDispatches = 0
let requestLog: Array<SafeRequestLogEntry> = []
let cancellationStreamsDisconnected = 0
let cancellationStreamsFailsafeCompleted = 0
let cancellationStreamsOpened = 0
const rateLimitOncePrompts = new Set<string>()

const server = createServer(async (request, response) => {
  try {
    await handleRequest(request, response)
  } catch (error) {
    writeJson(response, 500, {
      error: {
        code: 'fixture_provider_error',
        message: error instanceof Error ? error.message : String(error),
        type: 'server_error',
      },
    })
  }
})

server.listen(requestedPort, host, () => {
  const address = server.address()
  const port =
    typeof address === 'object' && address ? address.port : requestedPort
  process.stdout.write(
    JSON.stringify({
      base_url: `http://${host}:${port}/v1`,
      object: 'fake_openai_provider',
      port,
      status: 'ready',
    }) + '\n',
  )
})

process.on('SIGTERM', () => {
  server.close(() => process.exit(0))
})

process.on('SIGINT', () => {
  server.close(() => process.exit(0))
})

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
) {
  const url = new URL(
    request.url ?? '/',
    `http://${request.headers.host ?? host}`,
  )

  if (request.method === 'GET' && url.pathname === '/health') {
    writeJson(response, 200, {
      object: 'fake_openai_provider.health',
      status: 'ok',
    })
    return
  }

  if (request.method === 'GET' && url.pathname === '/__fixture/stats') {
    writeJson(response, 200, {
      catalog_dispatches: catalogDispatches,
      chat_completion_dispatches: chatCompletionDispatches,
      embedding_dispatches: embeddingDispatches,
      request_log: requestLog,
      response_dispatches: responseDispatches,
      cancellation_streams_disconnected: cancellationStreamsDisconnected,
      cancellation_streams_failsafe_completed:
        cancellationStreamsFailsafeCompleted,
      cancellation_streams_opened: cancellationStreamsOpened,
      rate_limit_once_failures: rateLimitOncePrompts.size,
      object: 'fake_openai_provider.stats',
    })
    return
  }

  if (request.method === 'POST' && url.pathname === '/__fixture/reset') {
    catalogDispatches = 0
    chatCompletionDispatches = 0
    embeddingDispatches = 0
    requestLog = []
    responseDispatches = 0
    cancellationStreamsDisconnected = 0
    cancellationStreamsFailsafeCompleted = 0
    cancellationStreamsOpened = 0
    rateLimitOncePrompts.clear()
    writeJson(response, 200, {
      catalog_dispatches: catalogDispatches,
      chat_completion_dispatches: chatCompletionDispatches,
      object: 'fake_openai_provider.stats',
    })
    return
  }

  if (request.method === 'GET' && url.pathname === '/v1/models/user') {
    const token = readBearerToken(request.headers.authorization)
    catalogDispatches += 1
    recordSafeRequest(request, url.pathname, token)

    if (token !== openRouterCredential) {
      writeJson(response, 401, {
        error: {
          code: 'invalid_api_key',
          message: 'The controlled OpenRouter credential is invalid.',
          type: 'authentication_error',
        },
      })
      return
    }

    writeJson(response, 200, { data: openRouterRuntimeModels })
    return
  }

  if (request.method === 'GET' && url.pathname === '/v1/models') {
    response.setHeader('x-wheelrouter-test-fixture', 'controlled-openai-compatible')
    const token = readBearerToken(request.headers.authorization)
    catalogDispatches += 1
    recordSafeRequest(request, url.pathname, token)

    if (!token) {
      writeJson(response, 401, {
        error: {
          code: 'invalid_api_key',
          message: 'The controlled OpenAI credential is missing.',
          type: 'authentication_error',
        },
      })
      return
    }

    writeJson(response, 200, {
      data: [
        {
          created: 0,
          id: 'gpt-4.1-mini',
          object: 'model',
          owned_by: 'openai',
        },
      ],
      object: 'list',
    })
    return
  }

  const supportedPaths = [
    '/v1/chat/completions',
    '/v1/embeddings',
    '/v1/responses',
  ]
  if (request.method !== 'POST' || !supportedPaths.includes(url.pathname)) {
    writeJson(response, 404, {
      error: {
        code: 'fixture_route_not_found',
        message:
          'The fake provider implements the OpenRouter user catalog plus chat, responses, and embeddings routes.',
        type: 'invalid_request_error',
      },
    })
    return
  }

  const body = await readJson(request)
  const token = readBearerToken(request.headers.authorization)
  recordSafeRequest(request, url.pathname, token, body.model)
  if (url.pathname === '/v1/chat/completions') chatCompletionDispatches += 1
  if (url.pathname === '/v1/embeddings') embeddingDispatches += 1
  if (url.pathname === '/v1/responses') responseDispatches += 1

  if (hasControlledInputMarker(body, '[[fixture:http-500]]')) {
    response.setHeader('x-private-provider-debug', 'private-database-host')
    response.setHeader('x-request-id', 'fixture-private-http-500-request')
    writeJson(response, 500, {
      error: {
        code: 'fixture_private_internal_failure',
        message: 'Private database host and credential detail.',
        type: 'server_error',
      },
      private_provider_detail: 'private-database-host',
    })
    return
  }

  const rateLimitOncePrompt = readControlledInputMarker(
    body,
    '[[fixture:rate-limit-once]]',
  )
  if (rateLimitOncePrompt && !rateLimitOncePrompts.has(rateLimitOncePrompt)) {
    rateLimitOncePrompts.add(rateLimitOncePrompt)
    response.setHeader('retry-after', '1')
    response.setHeader('x-request-id', 'fixture-rate-limit-once')
    writeJson(response, 429, {
      error: {
        code: 'fixture_rate_limit_once',
        message: 'The controlled provider is rate limited for the first attempt.',
        type: 'rate_limit_error',
      },
    })
    return
  }

  if (token === 'fixture-provider-key-fails') {
    response.setHeader('retry-after', '7')
    response.setHeader('x-request-id', 'fixture-byok-rate-limited')
    writeJson(response, 429, {
      error: {
        code: 'fixture_byok_rate_limited',
        message: 'The controlled BYOK credential is rate limited.',
        type: 'rate_limit_error',
      },
    })
    return
  }
  if (
    token === 'fixture-provider-shared-key-fails' &&
    shouldFailControlledSharedProvider(body)
  ) {
    response.setHeader('x-request-id', 'fixture-shared-unavailable')
    writeJson(response, 503, {
      error: {
        code: 'fixture_shared_provider_unavailable',
        message: 'The controlled shared provider credential is unavailable.',
        type: 'server_error',
      },
    })
    return
  }
  if (
    token === 'fixture-provider-fallback-key' &&
    hasControlledInputMarker(body, '[[fixture:all-candidates-fail]]')
  ) {
    const failedUsage =
      url.pathname === '/v1/chat/completions'
        ? {
            completion_tokens: 0,
            prompt_tokens: 17,
            total_tokens: 17,
          }
        : null
    writeJson(response, 502, {
      error: {
        code: 'fixture_fallback_provider_unavailable',
        message: 'The controlled fallback provider is unavailable.',
        type: 'server_error',
      },
      ...(failedUsage ? { usage: failedUsage } : {}),
    })
    return
  }

  const model = readString(body.model) ?? 'openai/gpt-4.1-mini'
  if (url.pathname === '/v1/responses') {
    const id = `resp_fixture_${Date.now()}`
    response.setHeader('x-request-id', `fixture-openai-responses-${id}`)
    writeJson(response, 200, {
      id,
      model,
      object: 'response',
      output_text: 'Hi from the controlled Responses fixture.',
      usage: {
        input_tokens: 13,
        output_tokens: 5,
        total_tokens: 18,
      },
    })
    return
  }

  if (url.pathname === '/v1/embeddings') {
    const id = `emb_fixture_${Date.now()}`
    response.setHeader('x-request-id', `fixture-openai-embeddings-${id}`)
    writeJson(response, 200, {
      data: [{ embedding: [0.1, 0.2, 0.3], index: 0, object: 'embedding' }],
      id,
      model,
      object: 'list',
      usage: { prompt_tokens: 50, total_tokens: 50 },
    })
    return
  }

  const promptTokens = 11
  const completionTokens = 7
  const totalTokens = promptTokens + completionTokens
  const id = `chatcmpl_fixture_${Date.now()}`

  response.setHeader('x-request-id', `fixture-openai-${id}`)
  if (
    body.stream !== true &&
    hasMessageContent(body, 'Trigger controlled provider quota failure.')
  ) {
    response.setHeader('retry-after', '120')
    response.setHeader('x-request-id', `fixture-openai-quota-${id}`)
    writeJson(response, 429, {
      error: {
        code: 'insufficient_quota',
        message: 'Controlled provider quota is exhausted.',
        type: 'rate_limit_error',
      },
    })
    return
  }
  if (
    body.stream !== true &&
    hasMessageContent(body, 'Trigger controlled provider rate limit.')
  ) {
    response.setHeader('retry-after', '3')
    response.setHeader('x-request-id', `fixture-openai-rate-limit-${id}`)
    writeJson(response, 429, {
      error: {
        code: 'rate_limit_exceeded',
        message: 'Controlled provider rate limit is active.',
        type: 'rate_limit_error',
      },
    })
    return
  }
  if (
    body.stream !== true &&
    model === 'gpt-4o-mini' &&
    isFusionJudgeFailureFixture(body)
  ) {
    writeJson(response, 503, {
      error: {
        code: 'fixture_fusion_judge_unavailable',
        message: 'Controlled Fusion judge is unavailable.',
        type: 'server_error',
      },
    })
    return
  }
  if (
    body.stream !== true &&
    hasMessageContent(body, 'Trigger controlled Fusion all-panels failure.')
  ) {
    writeJson(response, 503, {
      error: {
        code: 'fixture_fusion_all_panels_unavailable',
        message: 'Controlled Fusion panel is unavailable.',
        type: 'server_error',
      },
    })
    return
  }
  if (
    body.stream !== true &&
    model === 'gpt-4.1' &&
    hasMessageContent(body, 'Trigger controlled Fusion single-candidate 503.')
  ) {
    writeJson(response, 503, {
      error: {
        code: 'fixture_fusion_candidate_unavailable',
        message: 'Controlled Fusion candidate is unavailable.',
        type: 'server_error',
      },
    })
    return
  }
  if (body.stream === true) {
    if (
      hasMessageContent(body, 'Trigger controlled streaming tool calls.')
    ) {
      if (
        body.tool_choice !== 'required' ||
        body.parallel_tool_calls !== true ||
        !hasFunctionTool(body, 'get_weather') ||
        !hasFunctionTool(body, 'get_time')
      ) {
        writeJson(response, 400, {
          error: {
            code: 'fixture_tools_not_forwarded',
            message:
              'The gateway did not forward the required parallel tool contract.',
            type: 'invalid_request_error',
          },
        })
        return
      }
      writeSseToolCalls(response, {
        completionTokens,
        id,
        model,
        promptTokens,
        totalTokens,
      })
      return
    }
    if (hasMessageContent(body, 'Trigger controlled client cancellation.')) {
      writeSseCancellationFixture(response, { id, model })
      return
    }
    if (hasMessageContent(body, 'Trigger controlled mid-stream error.')) {
      writeSseError(response, { id, model })
      return
    }
    writeSse(response, {
      completionTokens,
      id,
      model,
      promptTokens,
      totalTokens,
    })
    return
  }
  writeJson(response, 200, {
    choices: [
      {
        finish_reason: 'stop',
        index: 0,
        message: {
          content: 'Hi from the controlled OpenAI-compatible fixture.',
          role: 'assistant',
        },
      },
    ],
    created: Math.floor(Date.now() / 1000),
    id,
    model,
    object: 'chat.completion',
    usage: {
      completion_tokens: completionTokens,
      prompt_tokens: promptTokens,
      total_tokens: totalTokens,
    },
  })
}

function readBearerToken(value: string | undefined) {
  return value?.startsWith('Bearer ') ? value.slice('Bearer '.length) : ''
}

function readCredentialAlias(token: string) {
  if (token === 'fixture-provider-key-fails') return 'prioritized'
  if (token === 'fixture-provider-shared-key-fails') return 'shared'
  if (token === 'fixture-provider-fallback-key') return 'fallback'
  if (token === openRouterCredential) return 'openrouter_byok'
  return token ? 'unrecognized' : 'missing'
}

function recordSafeRequest(
  request: IncomingMessage,
  path: string,
  token: string,
  model?: unknown,
) {
  const safeModel = readSafeModelId(model)
  requestLog.push({
    credential_alias: readCredentialAlias(token),
    method: request.method ?? 'UNKNOWN',
    path,
    ...(safeModel ? { model: safeModel } : {}),
  })
}

function readSafeModelId(value: unknown) {
  const model = readString(value)

  return model && model.length <= 200 && /^[A-Za-z0-9._~:/-]+$/.test(model)
    ? model
    : null
}

function createOpenRouterRuntimeModels() {
  return Array.from({ length: 305 }, (_, index) => {
    const suffix = String(index + 1).padStart(4, '0')
    const id = `fixture/runtime-model-${suffix}`

    return {
      architecture: {
        input_modalities: ['text'],
        instruct_type: null,
        modality: 'text->text',
        output_modalities: ['text'],
        tokenizer: 'Other',
      },
      canonical_slug: `${id}-controlled`,
      context_length: 128_000,
      created: 1_700_000_000 + index,
      description: `Controlled OpenRouter runtime text model ${suffix}.`,
      expiration_date: null,
      id,
      links: { details: `/api/v1/models/${id}-controlled/endpoints` },
      name: `Controlled Runtime Model ${suffix}`,
      pricing: {
        completion: '0.000002',
        prompt: '0.000001',
      },
      supported_parameters: [
        'max_completion_tokens',
        'max_tokens',
        'stream',
        'temperature',
        'tool_choice',
        'tools',
      ],
      top_provider: {
        context_length: 128_000,
        is_moderated: false,
        max_completion_tokens: 16_384,
      },
    }
  })
}

function writeSseError(
  response: ServerResponse,
  input: { id: string; model: string },
) {
  const created = Math.floor(Date.now() / 1000)
  const frames = [
    {
      choices: [
        {
          delta: { content: 'Partial controlled response.', role: 'assistant' },
          finish_reason: null,
          index: 0,
        },
      ],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
    {
      choices: [
        {
          delta: { content: '' },
          finish_reason: 'error',
          index: 0,
        },
      ],
      created,
      error: {
        code: 502,
        message: 'Controlled provider disconnected mid-stream.',
        metadata: { error_type: 'provider_unavailable' },
      },
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
  ]

  response.statusCode = 200
  response.setHeader('cache-control', 'no-cache')
  response.setHeader('content-type', 'text/event-stream; charset=utf-8')
  response.end(
    frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(''),
  )
}

function writeSseCancellationFixture(
  response: ServerResponse,
  input: { id: string; model: string },
) {
  cancellationStreamsOpened += 1
  let failsafeCompleted = false
  const frame = {
    choices: [
      {
        delta: {
          content: 'Partial response before cancellation.',
          role: 'assistant',
        },
        finish_reason: null,
        index: 0,
      },
    ],
    created: Math.floor(Date.now() / 1000),
    id: input.id,
    model: input.model,
    object: 'chat.completion.chunk',
  }

  response.statusCode = 200
  response.setHeader('cache-control', 'no-cache')
  response.setHeader('content-type', 'text/event-stream; charset=utf-8')
  response.flushHeaders()
  response.write(`data: ${JSON.stringify(frame)}\n\n`)

  const timeout = setTimeout(() => {
    if (!response.destroyed && !response.writableEnded) {
      failsafeCompleted = true
      cancellationStreamsFailsafeCompleted += 1
      response.end()
    }
  }, 3_000)
  response.once('close', () => {
    clearTimeout(timeout)
    if (!failsafeCompleted) cancellationStreamsDisconnected += 1
  })
}

function hasMessageContent(body: JsonObject, expected: string) {
  return (
    Array.isArray(body.messages) &&
    body.messages.some((message) => {
      const item = asJsonObject(message)
      return item.content === expected
    })
  )
}

function hasFunctionTool(body: JsonObject, expectedName: string) {
  return (
    Array.isArray(body.tools) &&
    body.tools.some((tool) => {
      const item = asJsonObject(tool)
      const fn = asJsonObject(item.function)
      return item.type === 'function' && fn.name === expectedName
    })
  )
}

function shouldFailControlledSharedProvider(body: JsonObject) {
  return (
    hasControlledInputMarker(body, 'BYOK routing') ||
    hasControlledInputMarker(body, 'shared provider failure') ||
    hasControlledInputMarker(body, '[[fixture:all-candidates-fail]]')
  )
}

function hasControlledInputMarker(body: JsonObject, marker: string) {
  if (readString(body.input)?.includes(marker) === true) return true
  return (
    Array.isArray(body.messages) &&
    body.messages.some((message) => {
      const content = readString(asJsonObject(message).content)
      return content?.includes(marker) === true
    })
  )
}

function readControlledInputMarker(body: JsonObject, marker: string) {
  const input = readString(body.input)
  if (input?.includes(marker)) return input
  if (!Array.isArray(body.messages)) return null

  for (const message of body.messages) {
    const content = readString(asJsonObject(message).content)
    if (content?.includes(marker)) return content
  }
  return null
}

function isFusionJudgeFailureFixture(body: JsonObject) {
  if (!Array.isArray(body.messages)) return false
  const messages = body.messages.map(asJsonObject)
  const system = messages.find((message) => message.role === 'system')
  const user = messages.find((message) => message.role === 'user')
  const content = typeof user?.content === 'string' ? user.content : ''

  return (
    system?.content ===
      'You are a fusion model. You are given a user question and several candidate answers from different AI models. Synthesize a single best answer that is more accurate, complete, and clear than any individual one. Reply in the same language as the question. Do not mention that you were given candidate answers.' &&
    content.startsWith(
      'Question:\n[[fixture:fusion:fuser-503]]\n\nCandidate answers:\n',
    ) &&
    content.endsWith('\n\nSynthesize the single best answer.')
  )
}

function asJsonObject(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {}
}

function writeSse(
  response: ServerResponse,
  input: {
    completionTokens: number
    id: string
    model: string
    promptTokens: number
    totalTokens: number
  },
) {
  const created = Math.floor(Date.now() / 1000)
  const frames = [
    {
      choices: [
        {
          delta: {
            content: 'Hi from the controlled OpenAI-compatible fixture.',
            role: 'assistant',
          },
          finish_reason: null,
          index: 0,
        },
      ],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
    {
      choices: [{ delta: {}, finish_reason: 'stop', index: 0 }],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
    {
      choices: [],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
      usage: {
        completion_tokens: input.completionTokens,
        prompt_tokens: input.promptTokens,
        total_tokens: input.totalTokens,
      },
    },
  ]

  response.statusCode = 200
  response.setHeader('cache-control', 'no-cache')
  response.setHeader('content-type', 'text/event-stream; charset=utf-8')
  response.end(
    `${frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')}data: [DONE]\n\n`,
  )
}

function writeSseToolCalls(
  response: ServerResponse,
  input: {
    completionTokens: number
    id: string
    model: string
    promptTokens: number
    totalTokens: number
  },
) {
  const created = Math.floor(Date.now() / 1000)
  const frames = [
    {
      choices: [
        {
          delta: {
            role: 'assistant',
            tool_calls: [
              {
                function: {
                  arguments: '{"city":"',
                  name: 'get_weather',
                },
                id: 'call_controlled_weather',
                index: 0,
                type: 'function',
              },
              {
                function: {
                  arguments: '{"timezone":"',
                  name: 'get_time',
                },
                id: 'call_controlled_time',
                index: 1,
                type: 'function',
              },
            ],
          },
          finish_reason: null,
          index: 0,
        },
      ],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                function: { arguments: 'Paris"}' },
                index: 0,
              },
              {
                function: { arguments: 'UTC"}' },
                index: 1,
              },
            ],
          },
          finish_reason: null,
          index: 0,
        },
      ],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
    {
      choices: [
        {
          delta: {},
          finish_reason: 'tool_calls',
          index: 0,
        },
      ],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
    },
    {
      choices: [],
      created,
      id: input.id,
      model: input.model,
      object: 'chat.completion.chunk',
      usage: {
        completion_tokens: input.completionTokens,
        prompt_tokens: input.promptTokens,
        total_tokens: input.totalTokens,
      },
    },
  ]

  response.statusCode = 200
  response.setHeader('cache-control', 'no-cache')
  response.setHeader('content-type', 'text/event-stream; charset=utf-8')
  response.end(
    `${frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')}data: [DONE]\n\n`,
  )
}

async function readJson(request: IncomingMessage): Promise<JsonObject> {
  const chunks: Array<Buffer> = []

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }

  const text = Buffer.concat(chunks).toString('utf8')
  if (!text) return {}

  try {
    const parsed = JSON.parse(text) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {}
  } catch {
    return {}
  }
}

function writeJson(response: ServerResponse, status: number, body: JsonObject) {
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.end(`${JSON.stringify(body)}\n`)
}

function readString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function readPort(value: string | undefined) {
  const port = Number(value ?? 0)
  return Number.isSafeInteger(port) && port >= 0 && port <= 65_535 ? port : 0
}
