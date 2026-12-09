import { describe, expect, it } from 'vitest'

import { readModelCatalogFilter } from '#/lib/ai/model-catalog-query.server'

describe('readModelCatalogFilter', () => {
  it('parses OpenRouter-compatible model discovery filters', () => {
    const request = new Request(
      'https://gateway.example/api/v1/models?' +
        'input_modalities=text,image&' +
        'output_modalities=text&' +
        'category=coding,fast&' +
        'provider=openai&' +
        'max_input_price=2&' +
        'max_output_price=8&' +
        'min_context=128000&' +
        'q=gpt&' +
        'supported_parameters=max_completion_tokens,tools',
    )
    const filter = readModelCatalogFilter(request)

    expect(filter).not.toBeInstanceOf(Response)
    expect(filter).toEqual({
      categories: ['coding', 'fast'],
      inputModalities: ['text', 'image'],
      maxInputPricePerMillionUsd: 2,
      maxOutputPricePerMillionUsd: 8,
      minContextWindow: 128_000,
      outputModalities: ['text'],
      providers: ['openai'],
      query: 'gpt',
      supportedParameters: ['max_completion_tokens', 'tools'],
      useRss: false,
      useRssChatLinks: false,
    })
  })

  it('parses RSS catalog output flags', () => {
    const request = new Request(
      'https://gateway.example/api/v1/models?use_rss=true&use_rss_chat_links=1',
    )
    const filter = readModelCatalogFilter(request)

    expect(filter).not.toBeInstanceOf(Response)
    expect(filter).toMatchObject({
      useRss: true,
      useRssChatLinks: true,
    })
  })

  it('treats an RSS Accept header as RSS catalog output', () => {
    const request = new Request('https://gateway.example/models?q=gpt', {
      headers: {
        accept: 'application/rss+xml',
      },
    })
    const filter = readModelCatalogFilter(request)

    expect(filter).not.toBeInstanceOf(Response)
    expect(filter).toMatchObject({
      query: 'gpt',
      useRss: true,
      useRssChatLinks: false,
    })
  })

  it('treats all as no modality filter for OpenRouter parity', () => {
    const request = new Request(
      'https://gateway.example/api/v1/models?input_modalities=all&output_modalities=all',
    )
    const filter = readModelCatalogFilter(request)

    expect(filter).not.toBeInstanceOf(Response)
    expect(filter).toMatchObject({
      inputModalities: undefined,
      outputModalities: undefined,
    })
  })

  it('returns OpenAI-shaped errors for unsupported filter values', async () => {
    const request = new Request(
      'https://gateway.example/api/v1/models?supported_parameters=prompt_cache_key',
    )
    const response = readModelCatalogFilter(request)

    expect(response).toBeInstanceOf(Response)
    const errorResponse = response as Response

    expect(errorResponse.status).toBe(400)
    await expect(errorResponse.json()).resolves.toMatchObject({
      error: {
        code: 'invalid_supported_parameters',
        param: 'supported_parameters',
      },
    })
  })

  it('validates provider filters before reaching the model registry', async () => {
    const request = new Request(
      'https://gateway.example/api/v1/models?provider=unknown',
    )
    const response = readModelCatalogFilter(request)

    expect(response).toBeInstanceOf(Response)
    await expect((response as Response).json()).resolves.toMatchObject({
      error: {
        code: 'invalid_provider',
        param: 'provider',
      },
    })
  })

  it('returns OpenAI-shaped errors for invalid price and context filters', async () => {
    const response = readModelCatalogFilter(
      new Request('https://gateway.example/api/v1/models?min_context=wide'),
    )

    expect(response).toBeInstanceOf(Response)
    await expect((response as Response).json()).resolves.toMatchObject({
      error: {
        code: 'invalid_min_context',
        param: 'min_context',
      },
    })
  })
})
