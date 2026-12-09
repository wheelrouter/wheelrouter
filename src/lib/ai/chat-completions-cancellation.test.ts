import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { createChatCompletionForModel } from '#/lib/ai/providers/index.server'

const mocks = vi.hoisted(() => ({
  createChatCompletionForModel: vi.fn<typeof createChatCompletionForModel>(),
}))

vi.mock('#/lib/ai/providers/index.server', () => ({
  createChatCompletionForModel: mocks.createChatCompletionForModel,
}))

import { handleChatCompletion } from '#/lib/ai/chat-completions.server'
import { gatewayModels } from '#/lib/ai/models'

beforeEach(() => {
  mocks.createChatCompletionForModel.mockReset()
})

describe('chat completion request cancellation', () => {
  it('dispatches a latest alias as its concrete callable model', async () => {
    mocks.createChatCompletionForModel.mockResolvedValue(Response.json({ choices: [] }))

    const response = await handleChatCompletion({
      messages: [{ content: 'hello', role: 'user' }],
      model: '~openai/gpt-4.1-mini-latest',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-gateway-model')).toBe('openai/gpt-4.1-mini')
    expect(mocks.createChatCompletionForModel).toHaveBeenCalledTimes(1)
    expect(mocks.createChatCompletionForModel.mock.calls[0]?.[0]).toMatchObject({
      id: 'openai/gpt-4.1-mini',
    })
    expect(mocks.createChatCompletionForModel.mock.calls[0]?.[1]).toMatchObject({
      model: 'openai/gpt-4.1-mini',
    })
  })

  it('rejects an embedding-only model before provider dispatch', async () => {
    const response = await handleChatCompletion({
      messages: [{ content: 'hello', role: 'user' }],
      model: 'openai/text-embedding-3-small',
    })

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'model_not_found' },
    })
    expect(mocks.createChatCompletionForModel).not.toHaveBeenCalled()
  })

  it('does not try the next model after the request signal aborts', async () => {
    const [firstModel, secondModel] = gatewayModels
    expect(firstModel).toBeDefined()
    expect(secondModel).toBeDefined()
    const abortController = new AbortController()
    mocks.createChatCompletionForModel.mockImplementationOnce(async () => {
      abortController.abort('client disconnected')
      return Response.json(
        { error: { code: 'request_cancelled' } },
        { status: 503 },
      )
    })

    const response = await handleChatCompletion(
      {
        messages: [{ content: 'hello', role: 'user' }],
        model: firstModel!.id,
        models: [firstModel!.id, secondModel!.id],
      },
      { signal: abortController.signal },
    )

    expect(response.status).toBe(503)
    expect(mocks.createChatCompletionForModel).toHaveBeenCalledTimes(1)
    const call = mocks.createChatCompletionForModel.mock.calls[0]!
    expect(call).toHaveLength(3)
    const [model, parsedBody, context] = call
    expect(model).toMatchObject({ id: firstModel!.id })
    expect(parsedBody).toMatchObject({
      model: firstModel!.id,
      models: [firstModel!.id, secondModel!.id],
    })
    expect(context?.signal).toBe(abortController.signal)
  })
})
