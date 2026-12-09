import { describe, expect, it } from 'vitest'
import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import { toDiscoveryChatPickerModels } from './discovery-chat-picker-models'

describe('Chat public discovery picker inventory', () => {
  it('shows the 400+ text-chat discovery models without treating them as callable', () => {
    const models = toDiscoveryChatPickerModels(openRouterDiscoverySnapshot.models)
    expect(models.length).toBeGreaterThan(400)
    expect(models.every(model =>
      model.discoveryOnly &&
      model.provider === 'openrouter' &&
      model.billingMode === 'external_byok' &&
      model.capabilities.input.includes('text') &&
      model.capabilities.output.includes('text'),
    )).toBe(true)
    expect(models.some(model => model.id === 'anthropic/claude-sonnet-4')).toBe(true)
  })

  it('excludes image/audio/video output-only rows from the text Chat picker', () => {
    const models = toDiscoveryChatPickerModels(openRouterDiscoverySnapshot.models)
    expect(models.some(model => model.id.includes('gpt-image'))).toBe(false)
  })
})
