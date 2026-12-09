import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import pg from 'pg'
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici'

const connection = process.env.TOOLS_TEST_DATABASE_URL?.trim()
if (!connection)
  throw new Error(
    'TOOLS_TEST_DATABASE_URL is required; runtime DATABASE_URL is never used.',
  )
const target = new URL(connection)
if (
  !['postgres:', 'postgresql:'].includes(target.protocol) ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
  !/^\/agw_tools_[a-z0-9_]+_test$/.test(target.pathname) ||
  target.search ||
  target.hash
) {
  throw new Error(
    'Use a dedicated loopback agw_tools_*_test database without URL overrides.',
  )
}
process.env.DATABASE_URL = connection
process.env.HTTP_PROXY = ''
process.env.HTTPS_PROXY = ''
process.env.OPENAI_API_KEY = 'local-tool-fixture'
process.env.ANTHROPIC_API_KEY = 'local-tool-fixture'
process.env.BILLING_ENVIRONMENT = 'live'
process.env.STRIPE_SECRET_KEY = 'sk_live_local_fixture_not_a_credential'

type Provider = 'openai' | 'anthropic'
type Boundary = 'normal' | 'missing_usage' | 'missing_done'
type ToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}
type Scenario = {
  provider: Provider
  stream: boolean
  parallel: boolean
  boundary: Boundary
  round: number
}
const tool = {
  type: 'function',
  function: {
    name: 'sum',
    description: 'Add two integers locally',
    parameters: {
      type: 'object',
      properties: { a: { type: 'integer' }, b: { type: 'integer' } },
      required: ['a', 'b'],
      additionalProperties: false,
    },
  },
}
const firstUsage = { prompt_tokens: 10, completion_tokens: 6, total_tokens: 16 }
const finalUsage = { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 }
const prompts = [{ role: 'user', content: 'Use the local sum function.' }]
const sql = new pg.Client({ connectionString: connection })
await sql.connect()
let owner = ''
let keyId = ''
let plaintextKey = ''
const owners: string[] = []
const originalDispatcher = getGlobalDispatcher()
const network = new MockAgent()
network.disableNetConnect()
setGlobalDispatcher(network)
let scenario: Scenario = {
  provider: 'openai',
  stream: false,
  parallel: false,
  boundary: 'normal',
  round: 0,
}
const observed: Record<string, unknown>[] = []
let fixtureFailure: unknown
const server = createServer(async (request, response) => {
  try {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = record(JSON.parse(Buffer.concat(chunks).toString()))
    observed.push(body)
    assert.equal(
      request.url,
      scenario.provider === 'openai' ? '/v1/chat/completions' : '/v1/messages',
    )
    checkProviderRequest(body, scenario)
    const calls = toolCalls(scenario.parallel)
    const answer =
      scenario.round === 1
        ? answerFromToolResults(body, scenario.provider, calls)
        : null
    if (scenario.stream) {
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      const wire =
        scenario.provider === 'openai'
          ? openAIStream(calls, answer, scenario.boundary)
          : anthropicStream(calls, answer, scenario.boundary)
      // Deliberately split every JSON and SSE frame across HTTP writes.
      for (let offset = 0; offset < wire.length; offset += 7)
        response.write(wire.slice(offset, offset + 7))
      response.end()
    } else {
      const usage = answer === null ? firstUsage : finalUsage
      const body =
        scenario.provider === 'openai'
          ? {
              id: 'fixture-provider-id',
              choices: [
                {
                  index: 0,
                  message: {
                    role: 'assistant',
                    content: answer,
                    ...(answer === null ? { tool_calls: calls } : {}),
                  },
                  finish_reason: answer === null ? 'tool_calls' : 'stop',
                },
              ],
              usage,
            }
          : {
              id: 'fixture-provider-id',
              content:
                answer === null
                  ? calls.map((call) => ({
                      type: 'tool_use',
                      id: call.id,
                      name: call.function.name,
                      input: JSON.parse(call.function.arguments),
                    }))
                  : [{ type: 'text', text: answer }],
              stop_reason: answer === null ? 'tool_use' : 'end_turn',
              usage: {
                input_tokens: usage.prompt_tokens,
                output_tokens: usage.completion_tokens,
              },
            }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }
  } catch (error) {
    fixtureFailure = error
    response.writeHead(400, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        error: { message: 'Controlled provider request assertion failed.' },
      }),
    )
  }
})

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  network.enableNetConnect(`127.0.0.1:${address.port}`)
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}/v1`
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${address.port}`
  const { handleChatCompletionsApiPost } =
    await import('../src/lib/ai/chat-completions-api.server')
  const { runWithRequestDatabase } = await import('../src/db/index')
  const { readChatCompletionStream, validateChatCompletionStream } =
    await import('../src/lib/chat/use-chat-completion')
  const results: Record<string, unknown>[] = []

  async function dispatch(messages: unknown[]) {
    const before = observed.length
    const response = await runWithRequestDatabase(connection!, () =>
      handleChatCompletionsApiPost(
        new Request('http://gateway.fixture/v1/chat/completions', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${plaintextKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model:
              scenario.provider === 'openai'
                ? 'openai/gpt-4.1-mini'
                : 'anthropic/claude-sonnet-5',
            provider: { only: [scenario.provider], allow_fallbacks: false },
            messages,
            tools: [tool],
            tool_choice:
              scenario.round === 1
                ? 'none'
                : { type: 'function', function: { name: 'sum' } },
            parallel_tool_calls: scenario.parallel,
            max_tokens: 64,
            stream: scenario.stream,
            ...(scenario.stream
              ? { stream_options: { include_usage: true } }
              : {}),
          }),
        }),
      ),
    )
    if (fixtureFailure) throw fixtureFailure
    if (response.status !== 200)
      assert.fail(
        `${JSON.stringify(scenario)}: HTTP ${response.status}: ${await response.text()}`,
      )
    assert.equal(
      observed.length - before,
      1,
      'A round must dispatch only once.',
    )
    const generation = response.headers.get('x-generation-id')
    assert.ok(generation)
    return { response, generation }
  }

  for (const provider of ['openai', 'anthropic'] as const) {
    for (const stream of [false, true]) {
      for (const parallel of [false, true]) {
        await seedOwner()
        scenario = { provider, stream, parallel, boundary: 'normal', round: 0 }
        const first = await dispatch(prompts)
        let calls: ToolCall[]
        if (stream) {
          const parsed = await readChatCompletionStream(first.response, {
            onContent() {},
          })
          assert.equal(validateChatCompletionStream(parsed).ok, true)
          assert.deepEqual(
            parsed.usage && usageNumbers(parsed.usage),
            firstUsage,
          )
          calls = parsed.tool_calls.map(({ id, type, function: fn }) => ({
            id,
            type,
            function: fn,
          }))
        } else {
          const body = record(await first.response.json())
          const choice = record(array(body.choices)[0])
          assert.equal(choice.finish_reason, 'tool_calls')
          calls = readToolCalls(record(choice.message).tool_calls)
          assert.deepEqual(usageNumbers(body.usage), firstUsage)
        }
        assert.deepEqual(calls, toolCalls(parallel))
        // This is the application executing a pure local function, not a gateway server tool.
        const toolResults = calls
          .map((call) => ({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify({ sum: executeSum(call) }),
          }))
          .reverse()
        scenario.round = 1
        const second = await dispatch([
          ...prompts,
          { role: 'assistant', content: null, tool_calls: calls },
          ...toolResults,
        ])
        assert.notEqual(first.generation, second.generation)
        const expectedAnswer = parallel ? 'sum=5,18' : 'sum=5'
        if (stream) {
          const parsed = await readChatCompletionStream(second.response, {
            onContent() {},
          })
          assert.equal(validateChatCompletionStream(parsed).ok, true)
          assert.equal(parsed.content, expectedAnswer)
          assert.deepEqual(usageNumbers(parsed.usage), finalUsage)
        } else {
          const body = record(await second.response.json())
          assert.equal(
            record(record(array(body.choices)[0]).message).content,
            expectedAnswer,
          )
          assert.deepEqual(usageNumbers(body.usage), finalUsage)
        }
        await assertSettled(first.generation, firstUsage)
        await assertSettled(second.generation, finalUsage)
        results.push({
          provider,
          protocol: stream ? 'SSE' : 'JSON',
          calls: calls.length,
          rounds: 2,
          tokens: 33,
          idMatched: true,
          state: 'settled',
        })
      }
    }
    for (const boundary of ['missing_usage', 'missing_done'] as const) {
      await seedOwner()
      scenario = { provider, stream: true, parallel: false, boundary, round: 0 }
      const { response, generation } = await dispatch(prompts)
      const parsed = await readChatCompletionStream(response, {
        onContent() {},
      })
      if (boundary === 'missing_usage') assert.equal(parsed.usage, undefined)
      else assert.equal(validateChatCompletionStream(parsed).ok, false)
      const usage = (
        await sql.query(
          'SELECT cost_micro_usd,stream_accounting_state FROM usage_event WHERE id=$1',
          [generation],
        )
      ).rows[0]
      assert.equal(usage.cost_micro_usd, null)
      assert.equal(usage.stream_accounting_state, 'pending')
      const billing = (
        await sql.query(
          'SELECT state FROM inference_billing_request WHERE generation_id=$1',
          [generation],
        )
      ).rows[0]
      assert.equal(billing.state, 'pending_reconciliation')
      assert.equal(
        (
          await sql.query(
            "SELECT id FROM credit_ledger WHERE usage_event_id=$1 AND type='debit'",
            [generation],
          )
        ).rowCount,
        0,
      )
      results.push({
        provider,
        protocol: 'SSE',
        boundary,
        rounds: 1,
        state: 'pending_reconciliation',
        unknownCost: null,
        debitCount: 0,
      })
    }
  }
  console.log(
    JSON.stringify(
      { passed: true, externalNetwork: 'blocked', results },
      null,
      2,
    ),
  )
} finally {
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  try {
    const { deleteFixtureUsers } = await import('./lib/delete-fixture-users')
    await deleteFixtureUsers(owners)
  } finally {
    await sql.end()
    await (globalThis as { pool?: pg.Pool }).pool?.end()
    setGlobalDispatcher(originalDispatcher)
    await network.close()
  }
}

async function seedOwner() {
  owner = randomUUID()
  keyId = randomUUID()
  plaintextKey = `sk-agw_${randomUUID()}`
  owners.push(owner)
  await sql.query(
    'INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$1,$2,true,now(),now())',
    [owner, `${owner}@example.invalid`],
  )
  await sql.query(
    "INSERT INTO api_key(id,user_id,name,key_hash,key_prefix,key_last4,tokens_per_minute) VALUES($1,$2,$1,$3,'fixture','test',100000)",
    [keyId, owner, createHash('sha256').update(plaintextKey).digest('hex')],
  )
  await sql.query(
    'INSERT INTO credit_wallet(id,user_id,balance_micro_usd) VALUES($1,$1,10000000)',
    [owner],
  )
  await sql.query(
    "INSERT INTO credit_ledger(id,user_id,type,amount_micro_usd,balance_after_micro_usd,billing_environment) VALUES($1,$2,'grant',10000000,10000000,'live')",
    [randomUUID(), owner],
  )
  await sql.query(
    'INSERT INTO user_data_policy(id,user_id,paid_train) VALUES($1,$1,true)',
    [owner],
  )
}

function record(value: unknown): Record<string, unknown> {
  assert.ok(
    value && typeof value === 'object' && !Array.isArray(value),
    'Expected fixture JSON object.',
  )
  return value as Record<string, unknown>
}
function array(value: unknown): unknown[] {
  assert.ok(Array.isArray(value))
  return value
}
function toolCalls(parallel: boolean): ToolCall[] {
  return [
    {
      id: 'call_sum_a',
      type: 'function',
      function: { name: 'sum', arguments: '{"a":2,"b":3}' },
    },
    ...(parallel
      ? [
          {
            id: 'call_sum_b',
            type: 'function' as const,
            function: { name: 'sum', arguments: '{"a":7,"b":11}' },
          },
        ]
      : []),
  ]
}
function readToolCalls(value: unknown): ToolCall[] {
  return array(value).map((value) => {
    const call = record(value)
    const fn = record(call.function)
    assert.equal(call.type, 'function')
    assert.equal(typeof call.id, 'string')
    assert.equal(typeof fn.name, 'string')
    assert.equal(typeof fn.arguments, 'string')
    return {
      id: call.id as string,
      type: 'function',
      function: { name: fn.name as string, arguments: fn.arguments as string },
    }
  })
}
function executeSum(call: ToolCall) {
  assert.equal(call.function.name, 'sum')
  const args = record(JSON.parse(call.function.arguments))
  assert.ok(Number.isSafeInteger(args.a) && Number.isSafeInteger(args.b))
  return Number(args.a) + Number(args.b)
}
function usageNumbers(value: unknown) {
  const usage = record(value)
  return {
    prompt_tokens: usage.prompt_tokens,
    completion_tokens: usage.completion_tokens,
    total_tokens: usage.total_tokens,
  }
}
function checkProviderRequest(
  body: Record<string, unknown>,
  current: Scenario,
) {
  const expectedChoice =
    current.round === 1
      ? 'none'
      : { type: 'function', function: { name: 'sum' } }
  if (current.provider === 'openai') {
    assert.deepEqual(body.tools, [tool])
    assert.deepEqual(body.tool_choice, expectedChoice)
    assert.equal(body.parallel_tool_calls, current.parallel)
  } else {
    assert.deepEqual(body.tools, [
      {
        name: tool.function.name,
        description: tool.function.description,
        input_schema: tool.function.parameters,
      },
    ])
    assert.deepEqual(
      body.tool_choice,
      current.round === 1
        ? { type: 'none' }
        : {
            type: 'tool',
            name: 'sum',
            disable_parallel_tool_use: !current.parallel,
          },
    )
  }
}
function answerFromToolResults(
  body: Record<string, unknown>,
  provider: Provider,
  calls: ToolCall[],
) {
  const messages = array(body.messages).map(record)
  let results: Record<string, unknown>[]
  if (provider === 'openai') {
    assert.deepEqual(
      readToolCalls(
        messages.find((message) => message.role === 'assistant')?.tool_calls,
      ),
      calls,
    )
    results = messages
      .filter((message) => message.role === 'tool')
      .map((message) => ({
        id: message.tool_call_id,
        content: message.content,
      }))
  } else {
    const blocks = messages.flatMap((message) =>
      Array.isArray(message.content) ? message.content.map(record) : [],
    )
    assert.deepEqual(
      blocks
        .filter((block) => block.type === 'tool_use')
        .map((block) => ({
          id: block.id,
          name: block.name,
          input: block.input,
        })),
      calls.map((call) => ({
        id: call.id,
        name: call.function.name,
        input: JSON.parse(call.function.arguments),
      })),
    )
    results = blocks
      .filter((block) => block.type === 'tool_result')
      .map((block) => ({ id: block.tool_use_id, content: block.content }))
  }
  assert.deepEqual(
    results.map((result) => result.id),
    calls.map((call) => call.id).reverse(),
  )
  return (
    'sum=' +
    calls
      .map((call) => {
        const result = results.find((result) => result.id === call.id)
        assert.ok(result && typeof result.content === 'string')
        const sum = record(JSON.parse(result.content)).sum
        assert.equal(sum, executeSum(call))
        return sum
      })
      .join(',')
  )
}
function event(value: unknown) {
  return `data: ${typeof value === 'string' ? value : JSON.stringify(value)}\n\n`
}
function openAIStream(
  calls: ToolCall[],
  answer: string | null,
  boundary: Boundary,
) {
  const frames: string[] = []
  const chunk = (delta: unknown, finish_reason: string | null = null) =>
    event({
      id: 'fixture-provider-id',
      choices: [{ index: 0, delta, finish_reason }],
    })
  if (answer === null) {
    calls.forEach((call, index) =>
      frames.push(
        chunk({
          tool_calls: [
            {
              ...call,
              index,
              function: {
                name: call.function.name,
                arguments: call.function.arguments.slice(0, 6),
              },
            },
          ],
        }),
      ),
    )
    ;[...calls.entries()]
      .reverse()
      .forEach(([index, call]) =>
        frames.push(
          chunk({
            tool_calls: [
              {
                index,
                function: { arguments: call.function.arguments.slice(6) },
              },
            ],
          }),
        ),
      )
  } else frames.push(chunk({ content: answer }))
  frames.push(chunk({}, answer === null ? 'tool_calls' : 'stop'))
  if (boundary !== 'missing_usage')
    frames.push(
      event({ choices: [], usage: answer === null ? firstUsage : finalUsage }),
    )
  if (boundary !== 'missing_done') frames.push(event('[DONE]'))
  return frames.join('')
}
function anthropicStream(
  calls: ToolCall[],
  answer: string | null,
  boundary: Boundary,
) {
  const usage = answer === null ? firstUsage : finalUsage
  const frames = [
    event({
      type: 'message_start',
      message: {
        id: 'fixture-provider-id',
        ...(boundary !== 'missing_usage'
          ? { usage: { input_tokens: usage.prompt_tokens, output_tokens: 0 } }
          : {}),
      },
    }),
  ]
  if (answer === null) {
    calls.forEach((call, index) =>
      frames.push(
        event({
          type: 'content_block_start',
          index,
          content_block: {
            type: 'tool_use',
            id: call.id,
            name: call.function.name,
            input: {},
          },
        }),
        event({
          type: 'content_block_delta',
          index,
          delta: {
            type: 'input_json_delta',
            partial_json: call.function.arguments.slice(0, 6),
          },
        }),
      ),
    )
    ;[...calls.entries()]
      .reverse()
      .forEach(([index, call]) =>
        frames.push(
          event({
            type: 'content_block_delta',
            index,
            delta: {
              type: 'input_json_delta',
              partial_json: call.function.arguments.slice(6),
            },
          }),
          event({ type: 'content_block_stop', index }),
        ),
      )
  } else
    frames.push(
      event({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'text', text: '' },
      }),
      event({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: answer },
      }),
      event({ type: 'content_block_stop', index: 0 }),
    )
  frames.push(
    event({
      type: 'message_delta',
      delta: { stop_reason: answer === null ? 'tool_use' : 'end_turn' },
      ...(boundary !== 'missing_usage'
        ? { usage: { output_tokens: usage.completion_tokens } }
        : {}),
    }),
  )
  if (boundary !== 'missing_done') frames.push(event({ type: 'message_stop' }))
  return frames.join('')
}
async function assertSettled(
  generation: string,
  expectedUsage: typeof firstUsage,
) {
  const usage = (
    await sql.query(
      'SELECT prompt_tokens,completion_tokens,total_tokens FROM usage_event WHERE id=$1',
      [generation],
    )
  ).rows[0]
  assert.deepEqual(usage, expectedUsage)
  assert.equal(
    (
      await sql.query(
        'SELECT state FROM inference_billing_request WHERE generation_id=$1',
        [generation],
      )
    ).rows[0]?.state,
    'settled',
  )
  assert.equal(
    (
      await sql.query(
        "SELECT id FROM credit_ledger WHERE usage_event_id=$1 AND type='debit'",
        [generation],
      )
    ).rowCount,
    1,
  )
}
