import { describe, expect, it } from 'vitest'
import { readManagedImageModels } from './sub2api-managed-image-config'

describe('managed image model configuration', () => {
  it('is default-off and parses an explicit priced allowlist', () => {
    expect(readManagedImageModels({})).toEqual([])
    expect(readManagedImageModels({ SUB2API_MANAGED_IMAGE_MODELS_JSON: JSON.stringify([{
      id: 'openai/gpt-image-2', name: 'GPT Image 2', upstream_model: 'gpt-image-2',
      max_cost_micro_usd: 250_000, max_images: 2,
      allowed_sizes: ['1024x1024'], allowed_qualities: ['auto', 'high'],
    }]) })).toEqual([{ id: 'openai/gpt-image-2', name: 'GPT Image 2', upstreamModel: 'gpt-image-2',
      maxCostMicroUsd: 250_000, maxImages: 2, allowedSizes: ['1024x1024'],
      allowedQualities: ['auto', 'high'] }])
  })

  it.each([
    'not-json', '{}', JSON.stringify([{ id: 'bad id', name: 'Image', upstream_model: 'gpt-image-2', max_cost_micro_usd: 1 }]),
    JSON.stringify([{ id: 'openai/image', name: 'Image', upstream_model: 'gpt-image-2', max_cost_micro_usd: 0 }]),
    JSON.stringify([{ id: 'openai/image', name: 'Image', upstream_model: 'gpt-image-2', max_cost_micro_usd: 1 },
      { id: 'openai/image', name: 'Other', upstream_model: 'gpt-image-3', max_cost_micro_usd: 1 }]),
    JSON.stringify([{ id: 'openai/image', name: 'Image', upstream_model: 'gpt-image-2', max_cost_micro_usd: 1,
      max_images: 1, allowed_sizes: [], allowed_qualities: ['auto'] }]),
    JSON.stringify([{ id: 'openai/image', name: 'Image', upstream_model: 'gpt-image-2', max_cost_micro_usd: 1,
      max_images: 11, allowed_sizes: ['1024x1024'], allowed_qualities: ['auto'] }]),
  ])('fails closed for invalid configuration', raw => {
    expect(() => readManagedImageModels({ SUB2API_MANAGED_IMAGE_MODELS_JSON: raw }))
      .toThrow('managed_core_image_models_invalid')
  })
})
