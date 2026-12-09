import { describe, expect, it } from 'vitest'

import {
  shouldForwardParam,
  toProviderChatCompletionBody,
} from '#/lib/provider-adapters/chat-completions.server'

// Certification: OpenAI-standard / sampling controls (`reasoning` /
// `reasoning_effort`, `prompt_cache_key`, `top_k`, `min_p`) are forwarded
// upstream ONLY when the target model's catalog `supported_parameters` declares
// support. Absent capability info is fail-closed (strip). Everything else
// (cache_control, web_search_options, transforms) stays stripped regardless.
// Fixture-driven; no live provider calls.

describe('shouldForwardParam (pure capability gate)', () => {
  it('forwards only when the supported set includes the param', () => {
    expect(shouldForwardParam('reasoning', ['reasoning', 'tools'])).toBe(true)
    expect(shouldForwardParam('reasoning', ['tools'])).toBe(false)
    expect(shouldForwardParam('prompt_cache_key', ['prompt_cache_key'])).toBe(true)
    expect(shouldForwardParam('top_k', ['top_k'])).toBe(true)
    expect(shouldForwardParam('min_p', ['min_p'])).toBe(true)
    expect(shouldForwardParam('top_k', ['reasoning'])).toBe(false)
  })

  it('fails closed when no capability info is provided', () => {
    expect(shouldForwardParam('reasoning', undefined)).toBe(false)
    expect(shouldForwardParam('reasoning', [])).toBe(false)
  })
})

describe('toProviderChatCompletionBody capability-gated passthrough', () => {
  const base = {
    messages: [{ content: 'hi', role: 'user' }],
    model: 'openai/gpt-5',
  }

  it('forwards reasoning + reasoning_effort when the model supports reasoning', () => {
    const forwarded = toProviderChatCompletionBody(
      { ...base, reasoning: { effort: 'high' }, reasoning_effort: 'high' },
      { model: 'gpt-5', supportedParameters: ['reasoning'] },
    )

    expect(forwarded.reasoning).toEqual({ effort: 'high' })
    expect(forwarded.reasoning_effort).toBe('high')
  })

  it('strips reasoning + reasoning_effort when the model does not support reasoning', () => {
    const forwarded = toProviderChatCompletionBody(
      { ...base, reasoning: { effort: 'high' }, reasoning_effort: 'high' },
      { model: 'gpt-5', supportedParameters: ['tools', 'temperature'] },
    )

    expect('reasoning' in forwarded).toBe(false)
    expect('reasoning_effort' in forwarded).toBe(false)
  })

  it('gates prompt_cache_key on its own catalog token', () => {
    const forwarded = toProviderChatCompletionBody(
      { ...base, prompt_cache_key: 'thread-42' },
      { model: 'gpt-5', supportedParameters: ['prompt_cache_key'] },
    )
    expect(forwarded.prompt_cache_key).toBe('thread-42')

    const stripped = toProviderChatCompletionBody(
      { ...base, prompt_cache_key: 'thread-42' },
      { model: 'gpt-5', supportedParameters: ['reasoning'] },
    )
    expect('prompt_cache_key' in stripped).toBe(false)
  })

  it('regression guard: top_k / cache_control / web_search_options stay stripped even when reasoning is supported', () => {
    const forwarded = toProviderChatCompletionBody(
      {
        ...base,
        reasoning_effort: 'high',
        top_k: 40,
        cache_control: { enabled: true },
        web_search_options: { search_context_size: 'medium' },
      },
      { model: 'gpt-5', supportedParameters: ['reasoning'] },
    )

    expect(forwarded.reasoning_effort).toBe('high')
    expect('top_k' in forwarded).toBe(false)
    expect('cache_control' in forwarded).toBe(false)
    expect('web_search_options' in forwarded).toBe(false)
  })

  it('gates top_k on its own catalog token', () => {
    const forwarded = toProviderChatCompletionBody(
      { ...base, top_k: 40 },
      { model: 'gpt-5', supportedParameters: ['top_k'] },
    )
    expect(forwarded.top_k).toBe(40)

    const stripped = toProviderChatCompletionBody(
      { ...base, top_k: 40 },
      { model: 'gpt-5', supportedParameters: ['reasoning'] },
    )
    expect('top_k' in stripped).toBe(false)
  })

  it('gates min_p on its own catalog token', () => {
    const forwarded = toProviderChatCompletionBody(
      { ...base, min_p: 0.05 },
      { model: 'gpt-5', supportedParameters: ['min_p'] },
    )
    expect(forwarded.min_p).toBe(0.05)

    const stripped = toProviderChatCompletionBody(
      { ...base, min_p: 0.05 },
      { model: 'gpt-5', supportedParameters: ['top_k'] },
    )
    expect('min_p' in stripped).toBe(false)
  })

  it('fail-closed: no capability info => top_k + min_p stripped', () => {
    const forwarded = toProviderChatCompletionBody(
      { ...base, top_k: 40, min_p: 0.05 },
      { model: 'gpt-5' },
    )

    expect('top_k' in forwarded).toBe(false)
    expect('min_p' in forwarded).toBe(false)
  })

  it('regression guard: cache_control / web_search_options / transforms stay stripped even when top_k + min_p are supported', () => {
    const forwarded = toProviderChatCompletionBody(
      {
        ...base,
        top_k: 40,
        min_p: 0.05,
        cache_control: { enabled: true },
        web_search_options: { search_context_size: 'medium' },
        transforms: ['middle-out'],
      },
      { model: 'gpt-5', supportedParameters: ['top_k', 'min_p'] },
    )

    expect(forwarded.top_k).toBe(40)
    expect(forwarded.min_p).toBe(0.05)
    expect('cache_control' in forwarded).toBe(false)
    expect('web_search_options' in forwarded).toBe(false)
    expect('transforms' in forwarded).toBe(false)
  })

  it('fail-closed: no capability info => reasoning + prompt_cache_key stripped', () => {
    const forwarded = toProviderChatCompletionBody(
      {
        ...base,
        reasoning: { effort: 'high' },
        reasoning_effort: 'high',
        prompt_cache_key: 'thread-42',
      },
      { model: 'gpt-5' },
    )

    expect('reasoning' in forwarded).toBe(false)
    expect('reasoning_effort' in forwarded).toBe(false)
    expect('prompt_cache_key' in forwarded).toBe(false)
  })
})
